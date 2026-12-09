import { useState } from 'react'
import { supabase, run, rpc, fetchProducts, fetchCategories, money } from '../lib.js'
import { useLoad, useAction, Status, Table, Note } from '../ui.jsx'

const BLANK = { id: '', name: '', category: 'General', price: '', stock: '0', barcode: '' }

export default function Products({ shopId, currency, low }) {
  const load = useLoad(async () => {
    const [products, categories] = await Promise.all([fetchProducts(shopId), fetchCategories(shopId)])
    return { products, categories }
  }, [shopId])
  const [form, setForm] = useState(BLANK)
  const [search, setSearch] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const { busy, message, act } = useAction()
  if (!load.data) return <Status load={load} />
  const { products, categories } = load.data
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const q = search.trim().toLowerCase()
  const shown = products.filter((p) => `${p.name} ${p.barcode} ${p.category}`.toLowerCase().includes(q))

  const save = async (e) => {
    e.preventDefault()
    const ok = await act(async () => {
      const row = { name: form.name.trim(), category: form.category, price: Number(form.price), barcode: form.barcode.trim() }
      if (!row.name) throw new Error('Enter a product name.')
      if (row.barcode && products.some((p) => p.barcode === row.barcode && p.id !== form.id))
        throw new Error('Another product already uses this barcode.')
      if (form.id) {
        // Stock is deliberately left out, so sales made while editing are not overwritten.
        const updated = await run(supabase.from('pos_products').update(row).eq('id', form.id).eq('shop_id', shopId).select('id'))
        if (!updated.length) throw new Error('The product was not updated. It may have been deleted.')
      } else {
        await run(supabase.from('pos_products').insert({ ...row, shop_id: shopId, stock: Number(form.stock) }))
      }
    }, 'Product saved.')
    if (ok) { setForm(BLANK); load.reload() }
  }

  const addStock = async (p) => {
    const input = window.prompt(`Units to add to "${p.name}" (current: ${p.stock}). Use a negative number to remove.`)
    if (input === null) return
    const delta = Number(input)
    if (!Number.isInteger(delta) || !delta) return window.alert('Enter a whole number other than 0.')
    await act(() => rpc('pos_adjust_stock', { p_shop_id: shopId, p_product_id: p.id, p_delta: delta }), `Stock updated for ${p.name}.`)
    load.reload()
  }

  const remove = async (p) => {
    if (!window.confirm(`Permanently delete "${p.name}"? Sales history is kept.`)) return
    await act(() => run(supabase.from('pos_products').delete().eq('id', p.id).eq('shop_id', shopId)), 'Product deleted.')
    if (form.id === p.id) setForm(BLANK)
    load.reload()
  }

  const addCategory = async (e) => {
    e.preventDefault()
    const name = newCategory.trim()
    const ok = await act(async () => {
      if (!name) throw new Error('Enter a category name.')
      if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error('That category already exists.')
      await run(supabase.from('pos_categories').insert({ shop_id: shopId, name }))
    }, 'Category added.')
    if (ok) { setNewCategory(''); load.reload() }
  }

  const removeCategory = async (c) => {
    if (!window.confirm(`Delete the category "${c.name}"?`)) return
    await act(async () => {
      const used = await run(supabase.from('pos_products').select('id').eq('shop_id', shopId).eq('category', c.name).limit(1))
      if (used.length) throw new Error('Move the products out of this category first.')
      await run(supabase.from('pos_categories').delete().eq('id', c.id).eq('shop_id', shopId))
    }, 'Category deleted.')
    load.reload()
  }

  return (
    <>
      <Note message={message} />
      <form className="card row" onSubmit={save}>
        <h3>{form.id ? 'Edit product' : 'New product'}</h3>
        <label>Name<input required value={form.name} onChange={set('name')} /></label>
        <label>Category
          <select value={form.category} onChange={set('category')}>
            {categories.map((c) => <option key={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Price ({currency})<input type="number" step="0.01" min="0" required value={form.price} onChange={set('price')} /></label>
        {!form.id && <label>Opening stock<input type="number" step="1" min="0" required value={form.stock} onChange={set('stock')} /></label>}
        <label>Barcode<input value={form.barcode} onChange={set('barcode')} /></label>
        <button className="primary" disabled={busy}>{form.id ? 'Save changes' : 'Add product'}</button>
        {form.id && <button type="button" onClick={() => setForm(BLANK)}>Cancel</button>}
      </form>

      <section className="card">
        <div className="row">
          <label>Search<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, barcode or category" /></label>
          <span className="muted">{shown.length} products · stock value {money(shown.reduce((a, p) => a + p.price * p.stock, 0))} {currency}</span>
        </div>
        <Table head={['Name', 'Category', 'Price', 'Stock', 'Barcode', '']} empty={!shown.length && 'No products found.'}>
          {shown.map((p) => (
            <tr key={p.id} className={p.stock <= 0 ? 'out' : p.stock <= low ? 'low' : ''}>
              <td>{p.name}</td><td>{p.category}</td><td>{money(p.price)}</td><td>{p.stock}</td><td>{p.barcode}</td>
              <td className="actions">
                <button disabled={busy} onClick={() => addStock(p)}>+ Stock</button>
                <button onClick={() => { setForm({ ...BLANK, ...p, price: String(p.price) }); window.scrollTo(0, 0) }}>Edit</button>
                <button className="danger" disabled={busy} onClick={() => remove(p)}>Delete</button>
              </td>
            </tr>
          ))}
        </Table>
      </section>

      <section className="card">
        <h3>Categories</h3>
        <div className="row">
          {categories.map((c) => (
            <span key={c.id} className="chip">{c.name}
              {c.name.toLowerCase() !== 'general' && <button aria-label={`Delete ${c.name}`} disabled={busy} onClick={() => removeCategory(c)}>×</button>}
            </span>
          ))}
        </div>
        <form className="row" onSubmit={addCategory}>
          <label>New category<input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} /></label>
          <button disabled={busy}>Add</button>
        </form>
      </section>
    </>
  )
}
