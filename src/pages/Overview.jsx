import { supabase, run, fetchProducts, fetchSales, summarize, money, dayKey } from '../lib.js'
import { useLoad, Status, Stat, Table, Bars } from '../ui.jsx'

export default function Overview({ shopId, currency, low }) {
  const load = useLoad(async () => {
    const start = new Date()
    start.setDate(start.getDate() - 6)
    const [sales, products, licenses] = await Promise.all([
      fetchSales(shopId, dayKey(start), dayKey(new Date())),
      fetchProducts(shopId),
      run(supabase.from('licenses').select('status,expires').eq('shop_id', shopId)),
    ])
    return { sales, products, licenses }
  }, [shopId])
  if (!load.data) return <Status load={load} />

  const { sales, products, licenses } = load.data
  const today = summarize(sales.filter((s) => dayKey(s.created_at) === dayKey(new Date())))
  const week = summarize(sales)
  const lowStock = products.filter((p) => p.stock <= low).sort((a, b) => a.stock - b.stock)
  const license = [...licenses].sort((a, b) => b.expires.localeCompare(a.expires))[0]

  return (
    <>
      <button onClick={load.reload} disabled={load.loading}>Refresh</button>
      {license && (license.status === 'blocked' || license.expires < dayKey(new Date())) && (
        <p className="note error">Your licence is {license.status === 'blocked' ? 'blocked' : `expired (${license.expires})`}.</p>
      )}
      <div className="grid">
        <Stat label="Sales today" value={`${money(today.total)} ${currency}`} />
        <Stat label="Transactions today" value={today.count} />
        <Stat label="Items sold today" value={today.items} />
        <Stat label="Low or out of stock" value={lowStock.length} />
      </div>
      <div className="two">
        <section className="card"><h3>Last 7 days</h3><Bars rows={week.days} format={money} /></section>
        <section className="card"><h3>Today by payment method</h3><Bars rows={today.methods} format={money} /></section>
        <section className="card">
          <h3>Top products (7 days)</h3>
          <Table head={['Product', 'Qty', 'Amount']} empty={!week.top.length && 'No sales yet.'}>
            {week.top.map((p) => <tr key={p.name}><td>{p.name}</td><td>{p.qty}</td><td>{money(p.amount)}</td></tr>)}
          </Table>
        </section>
        <section className="card">
          <h3>Restock soon</h3>
          <Table head={['Product', 'Stock']} empty={!lowStock.length && 'Nothing is running low.'}>
            {lowStock.map((p) => <tr key={p.id} className={p.stock ? 'low' : 'out'}><td>{p.name}</td><td>{p.stock}</td></tr>)}
          </Table>
        </section>
      </div>
    </>
  )
}
