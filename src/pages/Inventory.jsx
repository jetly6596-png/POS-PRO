import { useEffect, useState } from 'react'
import { supabase, fetchProducts, money, dayKey, downloadCsv } from '../lib.js'
import { useLoad, useAction, Status, Stat, Table, Note } from '../ui.jsx'

// counts: { productId: { counted: '12', expected: 10 } }
// "expected" is the system stock when the count was typed, so later sales are not undone.
export default function Inventory({ shopId, currency }) {
  const storageKey = `pos-count-${shopId}`
  const load = useLoad(() => fetchProducts(shopId), [shopId])
  const [counts, setCounts] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) || {} } catch { return {} }
  })
  const [search, setSearch] = useState('')
  const { busy, message, act } = useAction()
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(counts)) } catch { /* draft stays in memory */ }
  }, [counts, storageKey])
  if (!load.data) return <Status load={load} />
  const products = load.data

  const enter = async (p, counted) => {
    if (!/^\d*$/.test(counted)) return
    setCounts((c) => {
      const next = { ...c }
      if (counted === '') delete next[p.id]
      else next[p.id] = { counted, expected: c[p.id]?.expected ?? null }
      return next
    })
    if (counted === '' || counts[p.id]) return
    // Take the system stock at the moment of counting, not when the page opened.
    const { data } = await supabase.from('pos_products').select('stock').eq('id', p.id).single()
    setCounts((c) => (c[p.id] ? { ...c, [p.id]: { ...c[p.id], expected: data?.stock ?? p.stock } } : c))
  }

  const rows = products.filter((p) => counts[p.id] && counts[p.id].expected !== null).map((p) => {
    const { counted, expected } = counts[p.id]
    return { p, counted: Number(counted), expected, diff: Number(counted) - expected }
  })
  const changed = rows.filter((r) => r.diff !== 0)
  const q = search.trim().toLowerCase()
  const shown = products.filter((p) => `${p.name} ${p.barcode} ${p.category}`.toLowerCase().includes(q))

  const exportCount = () => downloadCsv(`inventory_${dayKey(new Date())}.csv`, [
    ['Product', 'Barcode', 'System stock', 'Counted', 'Difference', `Value of difference (${currency}, selling price)`],
    ...rows.map((r) => [r.p.name, r.p.barcode, r.expected, r.counted, r.diff, (r.diff * r.p.price).toFixed(2)]),
  ])

  const apply = async () => {
    if (!window.confirm(`Correct stock for ${changed.length} product(s)? Download the count first if you need a record.`)) return
    await act(async () => {
      const problems = []
      const done = rows.filter((r) => r.diff === 0).map((r) => r.p.id)
      for (const r of changed) {
        const { error } = await supabase.rpc('pos_adjust_stock', { p_shop_id: shopId, p_product_id: r.p.id, p_delta: r.diff })
        // Without a database error code the change may or may not have saved: never resend it.
        if (!error || !error.code) done.push(r.p.id)
        if (error) problems.push(`${r.p.name}: ${error.code ? error.message : 'connection lost, check its stock and recount'}`)
      }
      setCounts((c) => Object.fromEntries(Object.entries(c).filter(([id]) => !done.includes(id))))
      await load.reload()
      if (problems.length) throw new Error(problems.join(' | '))
    }, 'Stock corrected.')
  }

  return (
    <>
      <p className="muted">Type what you physically count. Leave the rest blank. Your draft is saved in this browser.</p>
      <Note message={message} />
      <div className="grid">
        <Stat label="Counted" value={`${rows.length} / ${products.length}`} />
        <Stat label="With differences" value={changed.length} />
        <Stat label={`Net difference (${currency})`} value={money(changed.reduce((a, r) => a + r.diff * r.p.price, 0))} />
      </div>
      <div className="row">
        <label>Search or scan<input value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <button className="primary" disabled={busy || !changed.length} onClick={apply}>Apply corrections</button>
        <button disabled={!rows.length} onClick={exportCount}>Download count (CSV)</button>
        <button disabled={busy || !Object.keys(counts).length} onClick={() => window.confirm('Discard this count?') && setCounts({})}>Discard</button>
      </div>
      <section className="card">
        <Table head={['Product', 'Barcode', 'System stock', 'Counted', 'Difference']} empty={!shown.length && 'No products found.'}>
          {shown.map((p) => {
            const row = rows.find((r) => r.p.id === p.id)
            return (
              <tr key={p.id}>
                <td>{p.name}</td><td>{p.barcode}</td><td>{row ? row.expected : p.stock}</td>
                <td><input className="count" inputMode="numeric" aria-label={`Counted ${p.name}`} disabled={busy}
                  value={counts[p.id]?.counted ?? ''} onChange={(e) => enter(p, e.target.value)} /></td>
                <td className={row?.diff ? (row.diff < 0 ? 'neg' : 'pos') : ''}>{row ? (row.diff > 0 ? `+${row.diff}` : row.diff) : ''}</td>
              </tr>
            )
          })}
        </Table>
      </section>
    </>
  )
}
