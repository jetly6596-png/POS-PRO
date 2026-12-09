import { useEffect, useState } from 'react'
import { supabase, rpc, run, dayKey, openedFromResetLink } from './lib.js'
import { useAction, useLoad, Note, Status } from './ui.jsx'
import Overview from './pages/Overview.jsx'
import Reports from './pages/Reports.jsx'
import Products from './pages/Products.jsx'
import Inventory from './pages/Inventory.jsx'
import Staff from './pages/Staff.jsx'
import Settings from './pages/Settings.jsx'

const PAGES = { Overview, Reports, Products, 'Inventory count': Inventory, Staff, Settings }
const PAID_PAGES = new Set(['Overview', 'Reports', 'Products', 'Inventory count', 'Staff'])

export default function App() {
  const [session, setSession] = useState(undefined)
  const [recovering, setRecovering] = useState(openedFromResetLink)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <p className="center muted">Loading…</p>
  if (!session) return <Login />
  if (recovering) return <NewPassword done={() => setRecovering(false)} />
  return <Dashboard key={session.user.id} user={session.user} />
}

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, message, act } = useAction()

  const signIn = (e) => {
    e.preventDefault()
    act(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    })
  }
  const reset = () =>
    act(async () => {
      if (!email) throw new Error('Enter your email first.')
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
      if (error) throw error
    }, 'If the account exists, a reset link has been emailed.')

  return (
    <form className="card center" onSubmit={signIn}>
      <h1>POS Pro Admin</h1>
      <p className="muted">Sign in with your POS Pro account.</p>
      <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <Note message={message} />
      <button className="primary" disabled={busy}>Sign in</button>
      <button type="button" className="link" disabled={busy} onClick={reset}>Forgot password?</button>
    </form>
  )
}

function NewPassword({ done }) {
  const [password, setPassword] = useState('')
  const { busy, message, act } = useAction()
  const save = async (e) => {
    e.preventDefault()
    const ok = await act(async () => {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
    })
    if (ok) done()
  }
  return (
    <form className="card center" onSubmit={save}>
      <h1>New password</h1>
      <label>At least 8 characters<input type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <Note message={message} />
      <button className="primary" disabled={busy}>Update password</button>
    </form>
  )
}

function Dashboard({ user }) {
  const [page, setPage] = useState('Overview')
  const [shopId, setShopId] = useState('')
  const shops = useLoad(async () => (await rpc('pos_my_shops')).filter((s) => s.role === 'admin'), [])
  const shop = shops.data?.find((s) => s.shop_id === shopId) || shops.data?.[0]
  const subscription = useLoad(async () => {
    if (!shop) return { status: 'missing', expires: '' }
    const rows = await run(supabase.from('licenses').select('status,expires')
      .eq('shop_id', shop.shop_id).order('expires', { ascending: false }).limit(1))
    return { ...(rows[0] || { status: 'missing', expires: '' }), shop_id: shop.shop_id }
  }, [shop?.shop_id])
  const signOut = () => supabase.auth.signOut()

  useEffect(() => {
    if (!shop) return undefined
    const timer = window.setInterval(() => subscription.reload(), 60_000)
    return () => window.clearInterval(timer)
  }, [shop?.shop_id, subscription.reload])

  if (!shops.data) return <div className="center"><Status load={shops} /><button onClick={signOut}>Sign out</button></div>
  if (!shop)
    return (
      <div className="card center">
        <h1>Admins only</h1>
        <p>{user.email} is not an active administrator of any shop.</p>
        <button onClick={signOut}>Sign out</button>
      </div>
    )

  const today = dayKey(new Date())
  const subscriptionActive = subscription.data?.shop_id === shop.shop_id
    && subscription.data.status === 'active'
    && subscription.data.expires > today
  const displayedPage = subscriptionActive || page === 'Settings' ? page : 'Settings'
  const restrictionMessage = subscription.loading
    ? 'Checking your subscription. Restricted features stay locked until it is verified.'
    : subscription.error
      ? 'Could not verify your subscription with Supabase.'
      : subscription.data.status === 'blocked'
        ? 'This shop subscription is blocked.'
        : subscription.data.status === 'missing'
          ? 'No subscription is assigned to this shop.'
          : `The subscription expired on ${subscription.data.expires || 'an unknown date'}.`

  return (
    <div className="layout">
      <nav>
        <h2>POS Pro</h2>
        {shops.data.length > 1 ? (
          <select aria-label="Shop" value={shop.shop_id} onChange={(e) => setShopId(e.target.value)}>
            {shops.data.map((s) => <option key={s.shop_id} value={s.shop_id}>{s.shop_name}</option>)}
          </select>
        ) : <p>{shop.shop_name}</p>}
        {Object.keys(PAGES).map((name) => (
          <button key={name} className={name === displayedPage ? 'active' : ''}
            disabled={PAID_PAGES.has(name) && !subscriptionActive}
            onClick={() => setPage(name)}>{name}</button>
        ))}
        <button className="out" onClick={signOut}>Sign out</button>
      </nav>
      <Shop key={shop.shop_id} shop={shop} user={user} page={displayedPage}
        subscriptionActive={subscriptionActive} subscription={subscription} restrictionMessage={restrictionMessage} />
    </div>
  )
}

function Shop({ shop, user, page, subscriptionActive, subscription, restrictionMessage }) {
  const settings = useLoad(async () => {
    const rows = await run(supabase.from('pos_shop_settings').select('key,value').eq('shop_id', shop.shop_id))
    return Object.fromEntries(rows.map((r) => [r.key, r.value]))
  }, [shop.shop_id])
  const Page = PAGES[page]
  return (
    <main>
      <h1>{page}</h1>
      {!subscriptionActive && (
        <section className="card note error" role="alert">
          <h2>Subscription renewal required</h2>
          <p>{restrictionMessage}</p>
          <p>New sales are blocked in POS Pro. Inventory, reports, and staff management unlock after renewal.</p>
          {subscription.error && <Status load={subscription} />}
          <button onClick={subscription.reload} disabled={subscription.loading}>Check subscription</button>
        </section>
      )}
      {settings.data ? (
        <Page shopId={shop.shop_id} user={user} settings={settings.data} reloadSettings={settings.reload}
          currency={settings.data.currency || 'HTG'} low={Number(settings.data.low_stock ?? 5)} />
      ) : <Status load={settings} />}
    </main>
  )
}
