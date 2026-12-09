import { useState } from 'react'
import { supabase, run } from '../lib.js'
import { useAction, Note } from '../ui.jsx'

const FIELDS = [
  ['business_name', 'Business name', { required: true }],
  ['address', 'Address'],
  ['phone', 'Phone'],
  ['currency', 'Currency', { required: true }],
  ['tax_rate', 'Tax rate (%)', { type: 'number', min: 0, max: 100, step: 'any', required: true }],
  ['low_stock', 'Low stock warning at', { type: 'number', min: 0, step: 1, required: true }],
  ['footer', 'Receipt footer'],
]

export default function Settings({ shopId, settings, reloadSettings }) {
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(FIELDS.map(([k]) => [k, settings[k] ?? ''])),
    tax_default: settings.tax_default ?? '0',
    receipt_width: settings.receipt_width ?? '80',
  }))
  const { busy, message, act } = useAction()
  const set = (k, v) => setForm({ ...form, [k]: v })

  const save = async (e) => {
    e.preventDefault()
    const ok = await act(() => run(supabase.from('pos_shop_settings').upsert(
      Object.entries(form).map(([key, value]) => ({ shop_id: shopId, key, value: String(value).trim() })),
      { onConflict: 'shop_id,key' })), 'Settings saved. Reopen the desktop app if it still shows the old values.')
    if (ok) reloadSettings()
  }

  return (
    <form className="card narrow" onSubmit={save}>
      {FIELDS.map(([k, label, props]) => (
        <label key={k}>{label}<input {...props} value={form[k]} onChange={(e) => set(k, e.target.value)} /></label>
      ))}
      <label>Receipt paper width
        <select value={form.receipt_width} onChange={(e) => set('receipt_width', e.target.value)}>
          <option value="58">58 mm</option><option value="80">80 mm</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={form.tax_default === '1'} onChange={(e) => set('tax_default', e.target.checked ? '1' : '0')} />
        Apply tax automatically to each sale
      </label>
      <Note message={message} />
      <button className="primary" disabled={busy}>Save settings</button>
    </form>
  )
}
