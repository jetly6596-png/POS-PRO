import { useState } from 'react'
import { supabase, run, rpc, all } from '../lib.js'
import { useLoad, useAction, Status, Table, Note } from '../ui.jsx'

// Digits only, so upper/lower-casing on the desktop side cannot change the code.
function newCode() {
  const digits = []
  while (digits.length < 16) {
    const [b] = crypto.getRandomValues(new Uint8Array(1))
    if (b < 250) digits.push(b % 10)
  }
  return digits.join('')
}
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export default function Staff({ shopId, user }) {
  const load = useLoad(async () => {
    const [members, invites] = await Promise.all([
      all(() => supabase.from('pos_shop_memberships').select('*').eq('shop_id', shopId).order('full_name').order('user_id')),
      run(supabase.from('pos_shop_invites').select('id,email,role,expires_at').eq('shop_id', shopId)
        .is('used_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false })),
    ])
    return { members, invites }
  }, [shopId])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('cashier')
  const [invite, setInvite] = useState(null)
  const [edit, setEdit] = useState(null)
  const { busy, message, act } = useAction()
  if (!load.data) return <Status load={load} />
  const { members, invites } = load.data

  const createInvite = async (e) => {
    e.preventDefault()
    const address = email.trim().toLowerCase()
    const ok = await act(async () => {
      if (members.some((m) => m.email.toLowerCase() === address)) throw new Error('That email is already on the staff list.')
      const code = newCode()
      await rpc('pos_create_invite', { p_shop_id: shopId, p_email: address, p_role: role, p_code_hash: await sha256(code) })
      setInvite({ email: address, code })
    })
    if (ok) { setEmail(''); load.reload() }
  }

  const update = async (m, changes, success) => {
    const next = { ...m, ...changes }
    const ok = await act(() => rpc('pos_update_member', {
      p_shop_id: shopId, p_user_id: m.user_id, p_full_name: next.full_name, p_role: next.role, p_active: next.active,
    }), success)
    if (ok) { setEdit(null); load.reload() }
  }

  const remove = async (m) => {
    if (!window.confirm(`Remove ${m.full_name} from this shop? Their sales history is kept.`)) return
    await act(() => rpc('pos_remove_member', { p_shop_id: shopId, p_user_id: m.user_id }), 'Staff member removed.')
    load.reload()
  }

  return (
    <>
      <Note message={message} />
      <form className="card row" onSubmit={createInvite}>
        <h3>Invite staff</h3>
        <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="cashier">Cashier</option><option value="admin">Administrator</option>
          </select>
        </label>
        <button className="primary" disabled={busy}>Create invite</button>
      </form>
      {invite && (
        <div className="card">
          <p>Give this code only to <b>{invite.email}</b>. It is shown once and expires in 7 days.</p>
          <p className="code">{invite.code}</p>
          <p className="muted">They create an account in the POS Pro desktop app with this email, then enter the code.</p>
          <button onClick={() => setInvite(null)}>Done</button>
        </div>
      )}
      <section className="card">
        <h3>Staff</h3>
        <Table head={['Name', 'Email', 'Role', 'Status', '']}>
          {members.map((m) => {
            const me = m.user_id === user.id
            const editing = edit?.user_id === m.user_id
            return (
              <tr key={m.user_id} className={m.active ? '' : 'void'}>
                <td>{editing ? <input aria-label="Full name" value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /> : m.full_name}</td>
                <td>{m.email}</td>
                <td>{editing && !me ? (
                  <select aria-label="Role" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                    <option value="cashier">Cashier</option><option value="admin">Administrator</option>
                  </select>
                ) : m.role === 'admin' ? 'Administrator' : 'Cashier'}</td>
                <td>{m.active ? 'Active' : 'Inactive'}</td>
                <td className="actions">
                  {editing ? (
                    <>
                      <button className="primary" disabled={busy} onClick={() => update(m, edit, 'Changes saved.')}>Save</button>
                      <button onClick={() => setEdit(null)}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setEdit(m)}>Edit</button>
                      {!me && <button disabled={busy} onClick={() => update(m, { active: !m.active }, 'Status changed.')}>{m.active ? 'Deactivate' : 'Activate'}</button>}
                      {!me && <button className="danger" disabled={busy} onClick={() => remove(m)}>Remove</button>}
                    </>
                  )}
                </td>
              </tr>
            )
          })}
        </Table>
      </section>
      <section className="card">
        <h3>Pending invitations</h3>
        <Table head={['Email', 'Role', 'Expires']} empty={!invites.length && 'None.'}>
          {invites.map((i) => <tr key={i.id}><td>{i.email}</td><td>{i.role}</td><td>{new Date(i.expires_at).toLocaleDateString()}</td></tr>)}
        </Table>
      </section>
    </>
  )
}
