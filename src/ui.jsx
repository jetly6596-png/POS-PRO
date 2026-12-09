import { useCallback, useEffect, useRef, useState } from 'react'

export function useLoad(loader, deps) {
  const [state, setState] = useState({ data: null, error: '', loading: true })
  const latest = useRef(0)
  const reload = useCallback(async () => {
    const id = ++latest.current
    setState((s) => ({ ...s, loading: true, error: '' }))
    try {
      const data = await loader()
      if (id === latest.current) setState({ data, error: '', loading: false })
    } catch (e) {
      if (id === latest.current) setState({ data: null, error: e.message, loading: false })
    }
  }, deps) // eslint-disable-line
  useEffect(() => { reload() }, [reload])
  return { ...state, reload }
}

// Runs one write at a time, so double clicks cannot apply it twice.
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const lock = useRef(false)
  async function act(fn, success) {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setMessage(null)
    try {
      await fn()
      if (success) setMessage({ text: success })
      return true
    } catch (e) {
      setMessage({ text: e.message, error: true })
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, message, act }
}

export const Note = ({ message }) =>
  message ? <p role="status" className={message.error ? 'note error' : 'note'}>{message.text}</p> : null

export function Status({ load }) {
  if (load.error) return <p className="note error">{load.error} <button onClick={load.reload}>Retry</button></p>
  if (!load.data) return <p className="muted">Loading…</p>
  return null
}

export const Stat = ({ label, value }) => (
  <div className="card stat"><span>{label}</span><strong>{value}</strong></div>
)

export const Table = ({ head, children, empty }) => (
  <div className="scroll">
    <table>
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
    {empty && <p className="muted">{empty}</p>}
  </div>
)

export function Bars({ rows, format }) {
  const max = Math.max(...rows.map((r) => r[1]), 1)
  if (!rows.length) return <p className="muted">No sales in this period.</p>
  return (
    <div className="bars">
      {rows.map(([label, value]) => (
        <div key={label} className="bar">
          <span>{label}</span>
          <div><i style={{ width: `${(value / max) * 100}%` }} /></div>
          <b>{format(value)}</b>
        </div>
      ))}
    </div>
  )
}
