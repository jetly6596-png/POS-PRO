import { createClient } from '@supabase/supabase-js'

// The publishable key is meant to be public. Row-level security protects the data.
// Never put a service_role or secret key in this app.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://sogkatdwlpooonkquphh.supabase.co'
const key = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_Ma7pq_mPdl27W-2d2EGZQQ_N7MzSk6i'

// Read before createClient, which consumes the URL fragment.
export const openedFromResetLink = window.location.hash.includes('type=recovery')
export const supabase = createClient(url, key)

export async function run(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data
}
export const rpc = (name, args) => run(supabase.rpc(name, args))

// The API caps rows per request, so read in pages until nothing is left.
export async function all(build) {
  const rows = []
  for (;;) {
    const page = await run(build().range(rows.length, rows.length + 999))
    if (!page.length) return rows
    rows.push(...page)
  }
}

export const money = (v) =>
  Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const dayKey = (d) => {
  const x = new Date(d)
  const p = (n) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`
}

export const fetchProducts = (shopId) =>
  all(() => supabase.from('pos_products').select('*').eq('shop_id', shopId).order('name').order('id'))

export const fetchCategories = (shopId) =>
  all(() => supabase.from('pos_categories').select('*').eq('shop_id', shopId).order('name'))

// from/to are YYYY-MM-DD in the viewer's time zone, both inclusive.
export function fetchSales(shopId, from, to) {
  const start = new Date(`${from}T00:00:00`)
  const end = new Date(`${to}T00:00:00`)
  end.setDate(end.getDate() + 1)
  return all(() =>
    supabase.from('pos_sales').select('*, pos_sale_items(*)').eq('shop_id', shopId)
      .gte('created_at', start.toISOString()).lt('created_at', end.toISOString())
      .order('created_at', { ascending: false }).order('id'))
}

export function summarize(sales) {
  const ok = sales.filter((s) => s.status === 'ok')
  const sum = (k) => ok.reduce((a, s) => a + Number(s[k]), 0)
  const methods = {}, days = {}, products = {}
  let items = 0
  for (const s of ok) {
    methods[s.payment_method] = (methods[s.payment_method] || 0) + Number(s.total)
    const d = dayKey(s.created_at)
    days[d] = (days[d] || 0) + Number(s.total)
    for (const i of s.pos_sale_items) {
      items += i.qty
      const p = (products[i.name] ||= { name: i.name, qty: 0, amount: 0 })
      p.qty += i.qty
      p.amount += Number(i.line_total)
    }
  }
  const total = sum('total')
  return {
    total, items, count: ok.length, tax: sum('tax'), discount: sum('discount'),
    average: ok.length ? total / ok.length : 0,
    methods: Object.entries(methods),
    days: Object.entries(days).sort(),
    top: Object.values(products).sort((a, b) => b.qty - a.qty || b.amount - a.amount).slice(0, 10),
  }
}

export function downloadCsv(filename, rows) {
  const cell = (v) => {
    let s = String(v ?? '')
    // Stop spreadsheet apps from running text as a formula.
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return `"${s.replaceAll('"', '""')}"`
  }
  const blob = new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
