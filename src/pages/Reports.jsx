import { useState } from 'react'
import { rpc, fetchSales, summarize, money, dayKey, downloadCsv } from '../lib.js'
import { useLoad, useAction, Status, Stat, Table, Bars, Note } from '../ui.jsx'

function preset(name) {
  const to = new Date()
  const from = new Date()
  if (name === 'This week') from.setDate(from.getDate() - ((from.getDay() + 6) % 7))
  if (name === 'This month') from.setDate(1)
  if (name === 'This year') from.setMonth(0, 1)
  return { from: dayKey(from), to: dayKey(to) }
}

export default function Reports({ shopId, user, settings, currency }) {
  const [range, setRange] = useState(preset('Today'))
  const [openId, setOpenId] = useState('')
  const load = useLoad(() => fetchSales(shopId, range.from, range.to), [shopId, range.from, range.to])
  const { busy, message, act } = useAction()
  const sales = load.data || []
  const s = summarize(sales)
  const open = sales.find((x) => x.id === openId)
  const file = `${range.from}_to_${range.to}`

  const voidSale = async (sale) => {
    if (!window.confirm(`Void ${sale.receipt_no} (${money(sale.total)} ${currency})? Stock will be restored.`)) return
    await act(() => rpc('pos_void_sale', { p_shop_id: shopId, p_sale_id: sale.id, p_voided_by: user.email }),
      `${sale.receipt_no} was voided.`)
    load.reload()
  }

  const exportSales = () => downloadCsv(`sales_${file}.csv`, [
    ['Receipt', 'Date', 'Cashier', 'Payment', 'Subtotal', 'Discount', 'Tax', 'Total', 'Paid', 'Change', 'Status'],
    ...sales.map((x) => [x.receipt_no, new Date(x.created_at).toLocaleString(), x.cashier, x.payment_method,
      x.subtotal, x.discount, x.tax, x.total, x.amount_paid, x.change_due, x.status]),
  ])
  const exportItems = () => downloadCsv(`items_${file}.csv`, [
    ['Receipt', 'Date', 'Cashier', 'Product', 'Category', 'Quantity', 'Price', 'Line total'],
    ...sales.filter((x) => x.status === 'ok').flatMap((x) => x.pos_sale_items.map((i) =>
      [x.receipt_no, new Date(x.created_at).toLocaleString(), x.cashier, i.name, i.category, i.qty, i.price, i.line_total])),
  ])

  return (
    <>
      <div className="row">
        {['Today', 'This week', 'This month', 'This year'].map((n) => <button key={n} onClick={() => setRange(preset(n))}>{n}</button>)}
        <label>From<input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
        <label>To<input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
        <button onClick={load.reload} disabled={load.loading}>Refresh</button>
      </div>
      <Note message={message} />
      {load.loading || !load.data ? <Status load={load.loading ? { ...load, data: null } : load} /> : (
        <>
          <div className="grid">
            <Stat label="Sales total" value={`${money(s.total)} ${currency}`} />
            <Stat label="Transactions" value={s.count} />
            <Stat label="Average sale" value={money(s.average)} />
            <Stat label="Items sold" value={s.items} />
            <Stat label="Tax" value={money(s.tax)} />
            <Stat label="Discounts" value={money(s.discount)} />
          </div>
          <div className="two">
            <section className="card"><h3>By day</h3><Bars rows={s.days} format={money} /></section>
            <section className="card">
              <h3>Top products</h3>
              <Table head={['Product', 'Qty', 'Amount']} empty={!s.top.length && 'No sales in this period.'}>
                {s.top.map((p) => <tr key={p.name}><td>{p.name}</td><td>{p.qty}</td><td>{money(p.amount)}</td></tr>)}
              </Table>
              <p className="muted">{s.methods.map(([m, v]) => `${m}: ${money(v)}`).join('  ·  ')}</p>
            </section>
          </div>
          <section className="card">
            <div className="row">
              <h3>Sales history</h3>
              <button onClick={exportSales} disabled={!sales.length}>Export sales CSV</button>
              <button onClick={exportItems} disabled={!sales.length}>Export items CSV</button>
            </div>
            <Table head={['Receipt', 'Date', 'Cashier', 'Payment', 'Total', 'Status', '']} empty={!sales.length && 'No sales in this period.'}>
              {sales.map((x) => (
                <tr key={x.id} className={x.status === 'void' ? 'void' : ''}>
                  <td>{x.receipt_no}</td><td>{new Date(x.created_at).toLocaleString()}</td><td>{x.cashier}</td>
                  <td>{x.payment_method}</td><td>{money(x.total)}</td><td>{x.status === 'void' ? 'VOID' : 'OK'}</td>
                  <td className="actions">
                    <button onClick={() => setOpenId(x.id)}>Receipt</button>
                    {x.status === 'ok' && <button className="danger" disabled={busy} onClick={() => voidSale(x)}>Void</button>}
                  </td>
                </tr>
              ))}
            </Table>
          </section>
        </>
      )}
      {open && (
        <div className="overlay">
          <div className="card receipt">
            <h3>{settings.business_name}</h3>
            <p>{settings.address}<br />{settings.phone}</p>
            <p>{open.receipt_no}<br />{new Date(open.created_at).toLocaleString()}<br />Cashier: {open.cashier}</p>
            {open.status === 'void' && <p><b>*** VOID SALE ***</b></p>}
            {open.pos_sale_items.map((i) => (
              <div key={i.id} className="line"><span>{i.qty} × {i.name}</span><span>{money(i.line_total)}</span></div>
            ))}
            <hr />
            <div className="line"><span>Subtotal</span><span>{money(open.subtotal)}</span></div>
            <div className="line"><span>Discount</span><span>{money(open.discount)}</span></div>
            <div className="line"><span>Tax ({Number(open.tax_rate)}%)</span><span>{money(open.tax)}</span></div>
            <div className="line"><b>TOTAL</b><b>{money(open.total)} {currency}</b></div>
            <div className="line"><span>{open.payment_method} paid</span><span>{money(open.amount_paid)}</span></div>
            <div className="line"><span>Change</span><span>{money(open.change_due)}</span></div>
            <p>{settings.footer}</p>
            <div className="row noprint">
              <button className="primary" onClick={() => window.print()}>Print</button>
              <button onClick={() => setOpenId('')}>Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
