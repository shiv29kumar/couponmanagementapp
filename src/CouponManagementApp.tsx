/*
README (short)

Project: Coupon Management (React single-file demo)

What this file contains:
- A single-file React component that implements an in-browser Coupon Management demo.
- Create coupons, list coupons, simulate user login (demo account hire-me@anshumat.org / HireMe@2025!), and compute the best coupon for a cart.

How to use
1. Create a new React app (Vite recommended):
   npm create vite@latest my-app --template react
   cd my-app
   npm install
2. Replace src/App.jsx with the content of this file.
3. Start: npm run dev

Notes & choices
- Persistence: in-memory only (local state). You can extend to localStorage or a backend.
- Duplicate coupon codes are rejected.
- Best-coupon selection: highest discount amount → earliest endDate → lexicographically smaller code.
- This is a demo frontend that implements the same business logic as a backend would. API endpoints are not provided; the logic runs locally.

Demo login:
Email: hire-me@anshumat.org
Password: HireMe@2025!

*/

import React, { useState, useMemo } from 'react';

// Utility helpers
const parseNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function todayISO() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

// Coupon evaluation logic (core of the assignment)
function evaluateEligibility(coupon, user, cart, usageCountForUser = 0) {
  const now = new Date();
  const start = new Date(coupon.startDate);
  const end = new Date(coupon.endDate);
  if (isNaN(start) || isNaN(end)) return { ok: false, reason: 'invalid dates' };
  if (now < start || now > end) return { ok: false, reason: 'outside validity window' };

  if (coupon.usageLimitPerUser && usageCountForUser >= coupon.usageLimitPerUser) {
    return { ok: false, reason: 'usage limit reached' };
  }

  const e = coupon.eligibility || {};

  // User-based
  if (e.allowedUserTiers && e.allowedUserTiers.length > 0) {
    if (!e.allowedUserTiers.includes(user.userTier)) return { ok: false, reason: 'user tier not allowed' };
  }
  if (e.minLifetimeSpend && user.lifetimeSpend < e.minLifetimeSpend) return { ok: false, reason: 'lifetime spend too low' };
  if (e.minOrdersPlaced && user.ordersPlaced < e.minOrdersPlaced) return { ok: false, reason: 'orders placed too low' };
  if (e.firstOrderOnly && user.ordersPlaced > 0) return { ok: false, reason: 'not first order' };
  if (e.allowedCountries && e.allowedCountries.length > 0) {
    if (!e.allowedCountries.includes(user.country)) return { ok: false, reason: 'country not allowed' };
  }

  // Cart-based
  const cartValue = cart.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  const itemsCount = cart.items.reduce((s, it) => s + it.quantity, 0);

  if (e.minCartValue && cartValue < e.minCartValue) return { ok: false, reason: 'cart value too low' };

  if (e.minItemsCount && itemsCount < e.minItemsCount) return { ok: false, reason: 'not enough items' };

  if (e.applicableCategories && e.applicableCategories.length > 0) {
    const has = cart.items.some((it) => e.applicableCategories.includes(it.category));
    if (!has) return { ok: false, reason: 'no applicable category in cart' };
  }
  if (e.excludedCategories && e.excludedCategories.length > 0) {
    const hasExcluded = cart.items.some((it) => e.excludedCategories.includes(it.category));
    if (hasExcluded) return { ok: false, reason: 'cart contains excluded category' };
  }

  return { ok: true };
}

function computeDiscountAmount(coupon, cart) {
  const cartValue = cart.items.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
  if (coupon.discountType === 'FLAT') {
    return Math.min(coupon.discountValue, cartValue);
  }
  if (coupon.discountType === 'PERCENT') {
    let discount = (coupon.discountValue / 100) * cartValue;
    if (coupon.maxDiscountAmount) discount = Math.min(discount, coupon.maxDiscountAmount);
    // Can't exceed cart value
    return Math.min(discount, cartValue);
  }
  return 0;
}

function findBestCoupon(coupons, user, cart, usageMap) {
  const candidates = [];
  for (const c of coupons) {
    const usageForUser = usageMap[`${c.code}::${user.userId}`] || 0;
    const evalRes = evaluateEligibility(c, user, cart, usageForUser);
    if (!evalRes.ok) continue;
    const discount = computeDiscountAmount(c, cart);
    if (discount <= 0) continue; // skip zero-value
    candidates.push({ coupon: c, discount });
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (b.discount !== a.discount) return b.discount - a.discount; // highest discount first
    const aEnd = new Date(a.coupon.endDate);
    const bEnd = new Date(b.coupon.endDate);
    if (aEnd - bEnd !== 0) return aEnd - bEnd; // earliest endDate first
    return a.coupon.code.localeCompare(b.coupon.code);
  });

  return candidates[0];
}

// Seed demo user (per assignment requirement)
const DEMO_USER = {
  userId: 'demo-1',
  email: 'hire-me@anshumat.org',
  password: 'HireMe@2025!',
  userTier: 'NEW',
  country: 'IN',
  lifetimeSpend: 0,
  ordersPlaced: 0,
};

export default function CouponManagementApp() {
  const [coupons, setCoupons] = useState([
    // small example coupon
    {
      code: 'WELCOME100',
      description: '₹100 off for new users',
      discountType: 'FLAT',
      discountValue: 100,
      maxDiscountAmount: undefined,
      startDate: todayISO(),
      endDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString().slice(0,10),
      usageLimitPerUser: 1,
      eligibility: { allowedUserTiers: ['NEW'], firstOrderOnly: true },
    },
  ]);

  const [usageMap, setUsageMap] = useState({}); // key: `${code}::${userId}` -> count

  const [currentUser, setCurrentUser] = useState(null);

  // Forms
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [form, setForm] = useState({
    code: '',
    description: '',
    discountType: 'FLAT',
    discountValue: 0,
    maxDiscountAmount: '',
    startDate: todayISO(),
    endDate: todayISO(),
    usageLimitPerUser: 1,
    // eligibility fields as comma-separated strings or numbers
    allowedUserTiers: '',
    minLifetimeSpend: '',
    minOrdersPlaced: '',
    firstOrderOnly: false,
    allowedCountries: '',
    minCartValue: '',
    applicableCategories: '',
    excludedCategories: '',
    minItemsCount: '',
  });

  const [createError, setCreateError] = useState('');

  // Cart builder
  const [cartItems, setCartItems] = useState([
    { productId: 'p1', category: 'electronics', unitPrice: 1500, quantity: 1 },
  ]);

  const cart = useMemo(() => ({ items: cartItems }), [cartItems]);

  function login() {
    if (loginEmail === DEMO_USER.email && loginPassword === DEMO_USER.password) {
      setCurrentUser({ ...DEMO_USER });
      setLoginEmail('');
      setLoginPassword('');
      return;
    }
    // allow arbitrary simulated user (quick way)
    const simulated = {
      userId: `u_${Math.random().toString(36).slice(2,8)}`,
      email: loginEmail || 'anon@local',
      password: loginPassword || '',
      userTier: 'REGULAR',
      country: 'IN',
      lifetimeSpend: 0,
      ordersPlaced: 0,
    };
    setCurrentUser(simulated);
    setLoginEmail('');
    setLoginPassword('');
  }

  function logout() {
    setCurrentUser(null);
  }

  function handleCreateCoupon(e) {
    e.preventDefault();
    setCreateError('');
    // validate code uniqueness
    if (!form.code) return setCreateError('Code required');
    if (coupons.some((c) => c.code === form.code)) return setCreateError('Duplicate code — rejected');

    const newCoupon = {
      code: form.code.trim(),
      description: form.description,
      discountType: form.discountType,
      discountValue: parseNumber(form.discountValue),
      maxDiscountAmount: form.maxDiscountAmount ? parseNumber(form.maxDiscountAmount) : undefined,
      startDate: form.startDate,
      endDate: form.endDate,
      usageLimitPerUser: form.usageLimitPerUser ? parseNumber(form.usageLimitPerUser) : undefined,
      eligibility: {
        allowedUserTiers: form.allowedUserTiers ? form.allowedUserTiers.split(',').map(s => s.trim()).filter(Boolean) : [],
        minLifetimeSpend: form.minLifetimeSpend ? parseNumber(form.minLifetimeSpend) : undefined,
        minOrdersPlaced: form.minOrdersPlaced ? parseNumber(form.minOrdersPlaced) : undefined,
        firstOrderOnly: !!form.firstOrderOnly,
        allowedCountries: form.allowedCountries ? form.allowedCountries.split(',').map(s=>s.trim()) : [],
        minCartValue: form.minCartValue ? parseNumber(form.minCartValue) : undefined,
        applicableCategories: form.applicableCategories ? form.applicableCategories.split(',').map(s=>s.trim()) : [],
        excludedCategories: form.excludedCategories ? form.excludedCategories.split(',').map(s=>s.trim()) : [],
        minItemsCount: form.minItemsCount ? parseNumber(form.minItemsCount) : undefined,
      },
    };

    setCoupons((c) => [...c, newCoupon]);
    // reset
    setForm({
      code: '',
      description: '',
      discountType: 'FLAT',
      discountValue: 0,
      maxDiscountAmount: '',
      startDate: todayISO(),
      endDate: todayISO(),
      usageLimitPerUser: 1,
      allowedUserTiers: '',
      minLifetimeSpend: '',
      minOrdersPlaced: '',
      firstOrderOnly: false,
      allowedCountries: '',
      minCartValue: '',
      applicableCategories: '',
      excludedCategories: '',
      minItemsCount: '',
    });
  }

  function addCartItem() {
    setCartItems((s) => [...s, { productId: `p${s.length+1}`, category: 'misc', unitPrice: 100, quantity: 1 }]);
  }

  function updateCartItem(idx, field, value) {
    setCartItems((s) => {
      const copy = [...s];
      copy[idx] = { ...copy[idx], [field]: field === 'category' ? value : (field === 'productId' ? value : parseNumber(value)) };
      return copy;
    });
  }

  function removeCartItem(idx) {
    setCartItems((s) => s.filter((_, i) => i !== idx));
  }

  function useCoupon(code) {
    if (!currentUser) return alert('login first');
    const key = `${code}::${currentUser.userId}`;
    setUsageMap((m) => ({ ...m, [key]: (m[key] || 0) + 1 }));
    alert(`Recorded use of coupon ${code} for user ${currentUser.email}`);
  }

  const best = currentUser ? findBestCoupon(coupons, currentUser, cart, usageMap) : null;

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-6xl mx-auto">
        <header className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">Coupon Management (React Demo)</h1>
          <div>
            {currentUser ? (
              <div className="flex items-center gap-2">
                <div className="text-sm">Signed in: <strong>{currentUser.email}</strong></div>
                <button onClick={logout} className="px-3 py-1 rounded bg-red-500 text-white text-sm">Logout</button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input placeholder="email" value={loginEmail} onChange={(e)=>setLoginEmail(e.target.value)} className="px-2 py-1 border" />
                <input placeholder="password" value={loginPassword} onChange={(e)=>setLoginPassword(e.target.value)} className="px-2 py-1 border" />
                <button onClick={login} className="px-3 py-1 rounded bg-blue-600 text-white">Login / Simulate</button>
                <button onClick={()=>{setLoginEmail(DEMO_USER.email); setLoginPassword(DEMO_USER.password);}} className="px-3 py-1 rounded bg-gray-200">Fill Demo</button>
              </div>
            )}
          </div>
        </header>

        <div className="grid grid-cols-3 gap-6">
          <section className="col-span-1 bg-white p-4 rounded shadow">
            <h2 className="font-semibold mb-2">Create Coupon</h2>
            <form onSubmit={handleCreateCoupon} className="space-y-2">
              <input value={form.code} onChange={(e)=>setForm({...form, code:e.target.value})} placeholder="Code" className="w-full px-2 py-1 border" />
              <input value={form.description} onChange={(e)=>setForm({...form, description:e.target.value})} placeholder="Description" className="w-full px-2 py-1 border" />
              <div className="flex gap-2">
                <select value={form.discountType} onChange={(e)=>setForm({...form, discountType:e.target.value})} className="px-2 py-1 border">
                  <option value="FLAT">FLAT</option>
                  <option value="PERCENT">PERCENT</option>
                </select>
                <input type="number" value={form.discountValue} onChange={(e)=>setForm({...form, discountValue:e.target.value})} className="px-2 py-1 border" />
                <input type="number" value={form.maxDiscountAmount} onChange={(e)=>setForm({...form, maxDiscountAmount:e.target.value})} placeholder="max (for %)" className="px-2 py-1 border" />
              </div>
              <div className="flex gap-2">
                <label className="text-xs">Start</label>
                <input type="date" value={form.startDate} onChange={(e)=>setForm({...form, startDate:e.target.value})} className="px-2 py-1 border" />
                <label className="text-xs">End</label>
                <input type="date" value={form.endDate} onChange={(e)=>setForm({...form, endDate:e.target.value})} className="px-2 py-1 border" />
              </div>
              <input type="number" value={form.usageLimitPerUser} onChange={(e)=>setForm({...form, usageLimitPerUser:e.target.value})} placeholder="usagePerUser" className="w-full px-2 py-1 border" />

              <details className="p-2 border rounded">
                <summary className="cursor-pointer">Eligibility (optional)</summary>
                <div className="mt-2 space-y-2">
                  <input value={form.allowedUserTiers} onChange={(e)=>setForm({...form, allowedUserTiers:e.target.value})} placeholder="allowedUserTiers (comma)" className="w-full px-2 py-1 border" />
                  <input value={form.minLifetimeSpend} onChange={(e)=>setForm({...form, minLifetimeSpend:e.target.value})} placeholder="minLifetimeSpend" className="w-full px-2 py-1 border" />
                  <input value={form.minOrdersPlaced} onChange={(e)=>setForm({...form, minOrdersPlaced:e.target.value})} placeholder="minOrdersPlaced" className="w-full px-2 py-1 border" />
                  <div className="flex items-center gap-2"><input type="checkbox" checked={form.firstOrderOnly} onChange={(e)=>setForm({...form, firstOrderOnly:e.target.checked})} /> <span>firstOrderOnly</span></div>
                  <input value={form.allowedCountries} onChange={(e)=>setForm({...form, allowedCountries:e.target.value})} placeholder="allowedCountries (IN,US)" className="w-full px-2 py-1 border" />
                  <input value={form.minCartValue} onChange={(e)=>setForm({...form, minCartValue:e.target.value})} placeholder="minCartValue" className="w-full px-2 py-1 border" />
                  <input value={form.applicableCategories} onChange={(e)=>setForm({...form, applicableCategories:e.target.value})} placeholder="applicableCategories (comma)" className="w-full px-2 py-1 border" />
                  <input value={form.excludedCategories} onChange={(e)=>setForm({...form, excludedCategories:e.target.value})} placeholder="excludedCategories (comma)" className="w-full px-2 py-1 border" />
                  <input value={form.minItemsCount} onChange={(e)=>setForm({...form, minItemsCount:e.target.value})} placeholder="minItemsCount" className="w-full px-2 py-1 border" />
                </div>
              </details>

              {createError && <div className="text-sm text-red-600">{createError}</div>}
              <button className="px-3 py-1 rounded bg-green-600 text-white">Create Coupon</button>
            </form>
          </section>

          <section className="col-span-1 bg-white p-4 rounded shadow">
            <h2 className="font-semibold mb-2">Coupons</h2>
            <div className="space-y-2 max-h-96 overflow-auto">
              {coupons.map((c) => (
                <div key={c.code} className="p-2 border rounded">
                  <div className="flex justify-between">
                    <div>
                      <div className="font-medium">{c.code}</div>
                      <div className="text-sm text-gray-600">{c.description}</div>
                    </div>
                    <div className="text-right text-sm">
                      <div>{c.discountType} {c.discountValue}{c.discountType==='PERCENT'?'%':''}</div>
                      <div className="text-xs">{c.startDate} → {c.endDate}</div>
                    </div>
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button onClick={()=>useCoupon(c.code)} className="px-2 py-1 rounded bg-indigo-500 text-white text-sm">Mark Used (for current user)</button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="col-span-1 bg-white p-4 rounded shadow">
            <h2 className="font-semibold mb-2">Cart & Best Coupon</h2>
            <div className="space-y-2">
              <div className="text-sm">Cart items</div>
              <div className="space-y-2">
                {cartItems.map((it, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input value={it.productId} onChange={(e)=>updateCartItem(idx,'productId', e.target.value)} className="px-2 py-1 border" />
                    <input value={it.category} onChange={(e)=>updateCartItem(idx,'category', e.target.value)} className="px-2 py-1 border" />
                    <input type="number" value={it.unitPrice} onChange={(e)=>updateCartItem(idx,'unitPrice', e.target.value)} className="px-2 py-1 border w-24" />
                    <input type="number" value={it.quantity} onChange={(e)=>updateCartItem(idx,'quantity', e.target.value)} className="px-2 py-1 border w-20" />
                    <button onClick={()=>removeCartItem(idx)} className="px-2 py-1 rounded bg-red-300">Del</button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <button onClick={addCartItem} className="px-3 py-1 rounded bg-gray-200">Add item</button>
                <div className="ml-auto">Cart value: ₹{cart.items.reduce((s,it)=>s+it.unitPrice*it.quantity,0)}</div>
              </div>

              <div className="mt-4">
                <div className="font-medium">Best coupon for current user</div>
                {currentUser ? (
                  best ? (
                    <div className="p-2 border rounded mt-2">
                      <div className="font-semibold">{best.coupon.code} — ₹{Math.round(best.discount)}</div>
                      <div className="text-sm text-gray-600">{best.coupon.description}</div>
                      <div className="mt-2">
                        <button onClick={()=>useCoupon(best.coupon.code)} className="px-3 py-1 rounded bg-green-500 text-white">Use Coupon</button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-sm text-gray-600 mt-2">No coupon applies</div>
                  )
                ) : (
                  <div className="text-sm text-gray-600 mt-2">Sign in to evaluate</div>
                )}
              </div>
            </div>
          </section>
        </div>

        <footer className="mt-6 text-xs text-gray-500">This is a self-contained React demo that performs coupon creation, eligibility evaluation, best-coupon selection, and usage tracking in-memory.</footer>
      </div>
    </div>
  );
}
