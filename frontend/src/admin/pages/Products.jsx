import ModalOverlay from '../components/ModalOverlay.jsx'
import React, { useState, useEffect, useCallback } from 'react'
import { Plus, Pencil, Trash2, X, Check, AlertCircle, Search, Package, Image, ChevronLeft, ChevronRight, Star } from 'lucide-react'
import { getCatStyle } from '../../lib/catColors.js'
import { COMPAT_PRESETS, parseCompat, canonCompat } from '../../lib/product.js'
import AdminDropdown from '../components/AdminDropdown.jsx'

const BASE  = '/api'
const h     = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('vrg_token')}` })
const hAuth = () => ({ Authorization: `Bearer ${localStorage.getItem('vrg_token')}` })

const empty = { name: '', description: '', price: '', category: '', stock: '', images: [], compat: [] }
const MAX_PHOTOS = 10

/* Allège les photos AVANT l'envoi : 1600 px max sur le grand côté, ré-encodées
   en JPEG. Une photo de téléphone (3-5 Mo) tombe à ~200-400 Ko : la boutique
   charge bien plus vite, surtout en 3G/4G. JPEG plutôt que WebP : WhatsApp
   n'affiche souvent pas les images WebP dans l'aperçu d'un lien partagé
   (og:image). Fond blanc pour les PNG transparents. Si le navigateur ne sait pas lire
   le fichier (ex. HEIC) ou si le résultat n'est pas plus léger, on garde
   l'original. Les GIF (souvent animés) ne sont pas touchés. */
const MAX_SIDE = 1600
async function compressImage(file) {
  if (!file.type || file.type === 'image/gif') return file
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!blob || blob.type !== 'image/jpeg' || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch { return file }
}

/* images arrive soit en tableau, soit en chaîne JSON (API admin) */
const toArr = (raw) => {
  if (Array.isArray(raw)) return raw
  try { return JSON.parse(raw || '[]') || [] } catch { return [] }
}

const ANIM_STYLE = `
@keyframes rowIn {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
`

export default function Products() {
  const [products,    setProducts]    = useState([])
  const [categories,  setCategories]  = useState([])
  const [modal,       setModal]       = useState(null)
  const [form,        setForm]        = useState(empty)
  const [busy,        setBusy]        = useState(false)
  const [msg,         setMsg]         = useState(null)
  const [catFilter,   setCatFilter]   = useState('all')
  const [search,      setSearch]      = useState('')
  const [promoModal,  setPromoModal]  = useState(null)  // product en cours
  const [promoForm,   setPromoForm]   = useState({ promo_active: false, promo_percent: 10 })
  const [promoBusy,   setPromoBusy]   = useState(false)

  /* Galerie photos : [{ src }] (déjà en ligne) ou [{ file, preview }] (à uploader).
     L'ordre est celui affiché en boutique ; la première est la photo principale. */
  const [gallery,   setGallery]   = useState([])
  const [uploading, setUploading] = useState(null)   // null | { done, total }
  const [dragOver,  setDragOver]  = useState(false)
  const [compatInput, setCompatInput] = useState('')

  const load = () =>
    fetch(`${BASE}/admin/products`, { headers: h() }).then(r => r.json()).then(setProducts)

  const loadCats = () =>
    fetch(`${BASE}/admin/categories`, { headers: h() }).then(r => r.json()).then(setCategories).catch(() => {})

  useEffect(() => { load(); loadCats() }, [])

  const revokeAll = (list) => list.forEach(g => g.preview && URL.revokeObjectURL(g.preview))

  const openAdd = () => {
    setForm(empty); setModal('add'); setMsg(null)
    revokeAll(gallery); setGallery([])
  }
  const openEdit = (p) => {
    setForm({ ...p, price: p.price, stock: p.stock, images: p.images || [], compat: parseCompat(p.compat) })
    setCompatInput('')
    setModal(p); setMsg(null)
    revokeAll(gallery)
    setGallery(toArr(p.images).filter(im => im?.src).map(im => ({ src: im.src })))
  }
  const closeModal = () => {
    setModal(null)
    revokeAll(gallery); setGallery([]); setMsg(null)
  }

  /* Ajout de fichiers (sélection multiple ou glisser-déposer) */
  const addFiles = useCallback((fileList) => {
    /* On n'exige pas un type image/* strict : certains mobiles (iPhone HEIC)
       envoient un type vide. Le backend valide de toute façon le format. */
    const files = Array.from(fileList || []).filter(f => !f.type || f.type.startsWith('image/'))
    if (!files.length) { if (fileList?.length) setMsg({ type: 'err', text: 'Ces fichiers ne sont pas des images' }); return }
    setGallery(prev => {
      const room = MAX_PHOTOS - prev.length
      if (files.length > room) setMsg({ type: 'err', text: `Maximum ${MAX_PHOTOS} photos par article` })
      else setMsg(null)
      return [...prev, ...files.slice(0, Math.max(0, room)).map(file => ({ file, preview: URL.createObjectURL(file) }))]
    })
  }, [])

  const onFileInput = (e) => { addFiles(e.target.files); e.target.value = '' }
  const onDrop = (e) => {
    e.preventDefault(); setDragOver(false)
    addFiles(e.dataTransfer.files)
  }

  /* Tags de compatibilité */
  const hasCompat    = (t) => form.compat.some(c => c.toLowerCase() === t.toLowerCase())
  const toggleCompat = (t) => setForm(f => ({
    ...f, compat: f.compat.some(c => c.toLowerCase() === t.toLowerCase())
      ? f.compat.filter(c => c.toLowerCase() !== t.toLowerCase())
      : [...f.compat, t],
  }))
  const addCustomCompat = () => {
    const t = canonCompat(compatInput.trim().replace(/\s+/g, ' ').slice(0, 30))
    if (t && !hasCompat(t) && form.compat.length < 15) setForm(f => ({ ...f, compat: [...f.compat, t] }))
    setCompatInput('')
  }

  const removePhoto = (i) => setGallery(prev => {
    const g = prev[i]; if (g?.preview) URL.revokeObjectURL(g.preview)
    return prev.filter((_, k) => k !== i)
  })
  const movePhoto = (i, dir) => setGallery(prev => {
    const j = i + dir
    if (j < 0 || j >= prev.length) return prev
    const next = [...prev]; [next[i], next[j]] = [next[j], next[i]]
    return next
  })
  const makeMain = (i) => setGallery(prev => [prev[i], ...prev.filter((_, k) => k !== i)])

  /* Upload + save */
  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      /* 1 — Upload des nouvelles photos, une par une, dans l'ordre de la galerie */
      const pending = gallery.filter(g => g.file).length
      let done = 0
      const images = []
      for (const g of gallery) {
        if (!g.file) { images.push({ src: g.src }); continue }
        setUploading({ done, total: pending })
        const fd = new FormData()
        fd.append('image', await compressImage(g.file))
        const up = await fetch(`${BASE}/admin/upload`, { method: 'POST', headers: hAuth(), body: fd })
        const upData = await up.json().catch(() => ({}))
        if (!up.ok) throw new Error(upData.error || `Erreur upload (${g.file.name})`)
        images.push({ src: upData.src })
        done++
      }
      setUploading(null)
      /* Les photos déjà en ligne ne sont plus ré-uploadées si on réessaie après une erreur */
      revokeAll(gallery)
      setGallery(images.map(im => ({ src: im.src })))

      /* 2 — Sauvegarder l'article */
      const body   = { ...form, price: Number(form.price), stock: Number(form.stock), images }
      const url    = modal === 'add' ? `${BASE}/admin/products` : `${BASE}/admin/products/${modal.id}`
      const method = modal === 'add' ? 'POST' : 'PUT'
      const res  = await fetch(url, { method, headers: h(), body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setMsg({ type: 'ok', text: modal === 'add' ? 'Article ajouté !' : 'Article mis à jour !' })
      await load(); await loadCats()
      setTimeout(() => closeModal(), 1200)
    } catch (err) {
      setUploading(null)
      setMsg({ type: 'err', text: err.message })
    } finally { setBusy(false) }
  }

  const archive = async (id) => {
    if (!confirm('Archiver cet article ?')) return
    await fetch(`${BASE}/admin/products/${id}`, { method: 'DELETE', headers: h() })
    load()
  }

  const openPromo = (p) => {
    setPromoModal(p)
    setPromoForm({ promo_active: !!p.promo_active, promo_percent: p.promo_percent || 10 })
  }

  const savePromo = async () => {
    if (!promoModal) return
    setPromoBusy(true)
    try {
      await fetch(`${BASE}/admin/products/${promoModal.id}/promo`, {
        method: 'PUT', headers: h(),
        body: JSON.stringify({ promo_percent: Number(promoForm.promo_percent), promo_active: promoForm.promo_active }),
      })
      await load()
      setPromoModal(null)
    } catch {} finally { setPromoBusy(false) }
  }

  const active   = products.filter(p => p.active)
  const archived = products.filter(p => !p.active)
  const cats     = ['all', ...categories.filter(c => products.some(p => p.category === c))]
  const filtered = products
    .filter(p => p.active)
    .filter(p => catFilter === 'all' || p.category === catFilter)
    .filter(p => !search || p.name.toLowerCase().includes(search.toLowerCase()))

  return (
    <div>
      <style>{ANIM_STYLE}</style>

      {/* Top bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--color-muted)' }}>
          {active.length} actifs · {archived.length} archivés · {filtered.length} affichés
        </div>
        <button onClick={openAdd} style={btnPrimary}>
          <Plus size={15} /> Ajouter un article
        </button>
      </div>

      {/* Category filter + search */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        {cats.map(c => {
          const s       = c === 'all' ? null : getCatStyle(c)
          const active  = catFilter === c
          return (
            <button key={c} onClick={() => setCatFilter(c)}
              style={{
                padding: '6px 14px', borderRadius: 8, border: '1px solid', cursor: 'pointer', fontSize: 12, fontWeight: 600, transition: 'all 0.15s',
                background:  active ? (s ? s.bg   : 'rgba(245,183,10,0.12)') : 'rgba(255,255,255,0.03)',
                borderColor: active ? (s ? s.border : 'rgba(245,183,10,0.3)') : 'rgba(255,255,255,0.08)',
                color:       active ? (s ? s.color  : 'var(--color-gold)')             : 'var(--color-muted)',
              }}>
              {c === 'all' ? `Tous (${products.length})` : `${c} (${products.filter(p => p.category === c).length})`}
            </button>
          )
        })}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--color-border)', borderRadius: 9, padding: '7px 12px' }}>
          <Search size={13} color="var(--color-subtle)" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher…"
            style={{ background: 'none', border: 'none', outline: 'none', fontSize: 13, color: 'var(--color-text)', width: 150, fontFamily: 'inherit' }} />
          {search && (
            <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-subtle)', display: 'flex', padding: 0 }}>
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="adm-table-scroll" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 14, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: '32%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '16%' }} />
          </colgroup>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
              {['Article', 'Catégorie', 'Prix', 'Stock', 'Statut', 'Actions'].map(col => (
                <th key={col} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{col}</th>
              ))}
            </tr>
          </thead>
        </table>
        <div style={{ maxHeight: '60vh', overflowY: 'auto', overflowX: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '32%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '16%' }} />
            </colgroup>
            <tbody>
              {filtered.map((p, i) => (
                <tr key={p.id}
                  style={{ borderBottom: i < filtered.length - 1 ? '1px solid var(--color-border)' : 'none', opacity: p.active ? 1 : 0.45, animation: 'rowIn 0.3s ease both', animationDelay: `${Math.min(i * 30, 300)}ms`, transition: 'background 0.15s' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <td style={{ padding: '13px 16px', fontWeight: 600, color: 'var(--color-text)', width: '30%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <ThumbImg images={p.images} name={p.name} category={p.category} />
                      <div style={{ minWidth: 0 }}>
                        {p.name}
                        {parseCompat(p.compat).length > 0 && (
                          <div style={{ fontSize: 10, fontWeight: 500, color: 'var(--color-muted)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {parseCompat(p.compat).join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '13px 16px', color: 'var(--color-muted)' }}>{p.category || '—'}</td>
                  <td style={{ padding: '13px 16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ color: p.promo_active ? 'var(--color-muted)' : 'var(--color-warning)', fontWeight: 700, textDecoration: p.promo_active ? 'line-through' : 'none', fontSize: p.promo_active ? 11 : 13 }}>
                        Ar {Number(p.price).toLocaleString('fr-FR')}
                      </span>
                      {p.promo_active ? (
                        <span style={{ color: 'var(--color-danger-text)', fontWeight: 800, fontSize: 13 }}>
                          Ar {Math.round(p.price * (1 - p.promo_percent / 100)).toLocaleString('fr-FR')}
                        </span>
                      ) : null}
                    </div>
                    {/* !! obligatoire : promo_active est un TINYINT — 0 && <jsx> rend le 0 */}
                    {!!p.promo_active && (
                      <span style={{ fontSize: 9, fontWeight: 800, padding: '1px 6px', borderRadius: 99, background: 'rgba(240,82,82,0.15)', color: 'var(--color-danger-text)', border: '1px solid rgba(240,82,82,0.25)' }}>
                        -{p.promo_percent}%
                      </span>
                    )}
                  </td>
                  <td style={{ padding: '13px 16px' }}>
                    <span style={{ fontWeight: 700, color: p.stock <= 5 ? 'var(--color-danger)' : p.stock <= 15 ? 'var(--color-warning)' : 'var(--color-success)' }}>{p.stock}</span>
                    {p.stock <= 5 && <span style={{ marginLeft: 6, fontSize: 10, color: 'var(--color-danger)', fontWeight: 700 }}>RUPTURE</span>}
                  </td>
                  <td style={{ padding: '13px 16px' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 99, background: p.active ? 'rgba(34,197,94,0.1)' : 'rgba(255,255,255,0.05)', color: p.active ? 'var(--color-success)' : 'var(--color-subtle)', border: `1px solid ${p.active ? 'rgba(34,197,94,0.2)' : 'rgba(255,255,255,0.08)'}` }}>
                      {p.active ? 'Actif' : 'Archivé'}
                    </span>
                  </td>
                  <td style={{ padding: '13px 16px' }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => openEdit(p)} style={btnIcon} title="Modifier"><Pencil size={13} /></button>
                      <button onClick={() => openPromo(p)}
                        style={{ ...btnIcon, color: p.promo_active ? 'var(--color-danger-text)' : 'var(--color-muted)', background: p.promo_active ? 'rgba(240,82,82,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${p.promo_active ? 'rgba(240,82,82,0.3)' : 'rgba(255,255,255,0.08)'}` }}
                        title="Gérer la promotion">
                        <span style={{ fontSize: 11, fontWeight: 900, lineHeight: 1 }}>%</span>
                      </button>
                      {p.active && <button onClick={() => archive(p.id)} style={{ ...btnIcon, color: 'var(--color-danger-text)' }} title="Archiver"><Trash2 size={13} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div style={{ padding: '48px', textAlign: 'center', color: 'var(--color-subtle)', fontSize: 13 }}>
              <Package size={32} style={{ marginBottom: 12, opacity: 0.3 }} />
              <div>{search ? `Aucun article pour « ${search} »` : products.length === 0 ? 'Aucun article — clique sur "Ajouter un article"' : 'Aucun article dans cette catégorie'}</div>
            </div>
          )}
        </div>
      </div>

      {/* ── Modal Promotion ─────────────────────────────────── */}
      {promoModal && (
        <ModalOverlay onClose={() => setPromoModal(null)}>
          <div style={{ background: 'var(--color-bg-alt)', border: '1px solid var(--color-border-strong)', borderRadius: 18, width: '100%', maxWidth: 380, padding: 24, display: 'flex', flexDirection: 'column', gap: 18, animation: 'rowIn 0.2s ease' }}>

            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>Promotion</div>
                <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 2 }}>{promoModal.name}</div>
              </div>
              <button onClick={() => setPromoModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-muted)', display: 'flex' }}>
                <X size={18} />
              </button>
            </div>

            {/* Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderRadius: 12, background: promoForm.promo_active ? 'rgba(240,82,82,0.08)' : 'rgba(255,255,255,0.03)', border: `1px solid ${promoForm.promo_active ? 'rgba(240,82,82,0.25)' : 'rgba(255,255,255,0.08)'}` }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>Promotion active</div>
                <div style={{ fontSize: 11, color: 'var(--color-muted)', marginTop: 2 }}>
                  {promoForm.promo_active ? 'Visible dans l\'onglet Promotions' : 'Désactivée'}
                </div>
              </div>
              <button onClick={() => setPromoForm(f => ({ ...f, promo_active: !f.promo_active }))}
                style={{ width: 48, height: 26, borderRadius: 99, border: 'none', cursor: 'pointer', background: promoForm.promo_active ? 'var(--color-danger-text)' : 'rgba(255,255,255,0.1)', position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                <span style={{ position: 'absolute', top: 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', left: promoForm.promo_active ? 25 : 3, transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.3)' }} />
              </button>
            </div>

            {/* Pourcentage */}
            <div>
              <label style={labelStyle}>Réduction (%)</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="range" min={5} max={90} step={5}
                  value={promoForm.promo_percent}
                  onChange={e => setPromoForm(f => ({ ...f, promo_percent: Number(e.target.value) }))}
                  style={{ flex: 1, accentColor: 'var(--color-danger-text)', cursor: 'pointer' }}
                />
                <div style={{ width: 52, height: 36, borderRadius: 9, background: 'rgba(240,82,82,0.12)', border: '1px solid rgba(240,82,82,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 900, color: 'var(--color-danger-text)', flexShrink: 0 }}>
                  -{promoForm.promo_percent}%
                </div>
              </div>
            </div>

            {/* Prix résultant */}
            <div style={{ padding: '12px 16px', borderRadius: 10, background: 'var(--color-surface)', border: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--color-muted)', marginBottom: 3 }}>Prix après réduction</div>
                <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--color-danger-text)', letterSpacing: '-0.5px' }}>
                  Ar {Math.round(promoModal.price * (1 - promoForm.promo_percent / 100)).toLocaleString('fr-FR')}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11, color: 'var(--color-muted)', marginBottom: 3 }}>Économie</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-success)' }}>
                  Ar {Math.round(promoModal.price * promoForm.promo_percent / 100).toLocaleString('fr-FR')}
                </div>
              </div>
            </div>

            {/* Boutons */}
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setPromoModal(null)}
                style={{ flex: 1, padding: 11, borderRadius: 10, border: '1px solid var(--color-border-strong)', background: 'none', color: 'var(--color-muted)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                Annuler
              </button>
              <button onClick={savePromo} disabled={promoBusy}
                style={{ flex: 1, padding: 11, borderRadius: 10, border: 'none', background: promoForm.promo_active ? 'var(--color-danger)' : 'rgba(255,255,255,0.07)', color: promoForm.promo_active ? '#fff' : 'var(--color-muted)', cursor: 'pointer', fontSize: 13, fontWeight: 700, opacity: promoBusy ? 0.6 : 1 }}>
                {promoBusy ? '…' : promoForm.promo_active ? '🏷 Activer' : 'Désactiver'}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* ── Modal ───────────────────────────────────────────── */}
      {modal && (
        <ModalOverlay onClose={closeModal}>
          <div style={{ background: 'var(--color-bg-alt)', border: '1px solid var(--color-border-strong)', borderRadius: 18, width: '100%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16, animation: 'rowIn 0.2s ease' }}>

            {/* Header modal */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>
                {modal === 'add' ? 'Nouvel article' : `Modifier · ${modal.name}`}
              </div>
              <button onClick={closeModal} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-muted)', display: 'flex' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* ── Galerie photos ────────────────────────── */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <label style={labelStyle}>Photos du produit</label>
                  <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{gallery.length}/{MAX_PHOTOS}</span>
                </div>
                <input id="prod-image-input" type="file" accept="image/*" multiple onChange={onFileInput} style={{ display: 'none' }} />

                {gallery.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8, marginBottom: 8 }}>
                    {gallery.map((g, i) => (
                      <div key={g.preview || g.src}
                        style={{ position: 'relative', aspectRatio: '1', borderRadius: 10, overflow: 'hidden', background: 'var(--color-bg-alt)',
                          border: i === 0 ? '2px solid var(--color-gold)' : '1px solid var(--color-border-strong)' }}>
                        <img src={g.preview || g.src} alt={`Photo ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                        {/* Boutons toujours visibles (pas de hover requis — indispensable sur mobile) */}
                        <button type="button" onClick={() => removePhoto(i)} aria-label={`Supprimer la photo ${i + 1}`} title="Supprimer"
                          style={{ ...thumbBtn, top: 4, right: 4, background: 'rgba(240,82,82,0.92)', color: '#fff' }}>
                          <X size={13} />
                        </button>
                        {i === 0
                          ? <span style={{ position: 'absolute', top: 4, left: 4, fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 99, background: 'var(--color-gold)', color: 'var(--color-on-gold)' }}>PRINCIPALE</span>
                          : <button type="button" onClick={() => makeMain(i)} aria-label={`Définir la photo ${i + 1} comme principale`} title="Photo principale"
                              style={{ ...thumbBtn, top: 4, left: 4 }}>
                              <Star size={12} />
                            </button>}
                        <div style={{ position: 'absolute', bottom: 4, left: 4, right: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <button type="button" onClick={() => movePhoto(i, -1)} disabled={i === 0} aria-label="Déplacer à gauche"
                            style={{ ...thumbBtn, position: 'static', opacity: i === 0 ? 0.3 : 1 }}>
                            <ChevronLeft size={14} />
                          </button>
                          {g.file && <span style={{ fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 99, background: 'rgba(245,183,10,0.9)', color: 'var(--color-on-gold)' }}>NOUVEAU</span>}
                          <button type="button" onClick={() => movePhoto(i, 1)} disabled={i === gallery.length - 1} aria-label="Déplacer à droite"
                            style={{ ...thumbBtn, position: 'static', opacity: i === gallery.length - 1 ? 0.3 : 1 }}>
                            <ChevronRight size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {gallery.length < MAX_PHOTOS && (
                  /* Drop zone : <label> natif → ouvre le sélecteur au tap sur mobile
                     (le .click() JS sur input display:none est bloqué par certains mobiles) */
                  <label
                    htmlFor="prod-image-input"
                    onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={onDrop}
                    style={{
                      display: 'block',
                      border: `2px dashed ${dragOver ? 'rgba(245,183,10,0.6)' : 'rgba(255,255,255,0.12)'}`,
                      borderRadius: 12, padding: gallery.length ? '14px 16px' : '32px 20px', textAlign: 'center', cursor: 'pointer',
                      background: dragOver ? 'rgba(245,183,10,0.05)' : 'rgba(255,255,255,0.02)',
                      transition: 'all 0.2s',
                    }}>
                    <div style={{ display: 'flex', flexDirection: gallery.length ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                      <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(245,183,10,0.1)', border: '1px solid rgba(245,183,10,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Image size={20} color="var(--color-gold)" />
                      </div>
                      <div style={{ textAlign: gallery.length ? 'left' : 'center' }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', marginBottom: 4 }}>
                          {gallery.length ? 'Ajouter d\'autres photos' : 'Toucher pour ajouter des photos'}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                          plusieurs à la fois possible — JPG, PNG, WebP, AVIF · max 5 Mo chacune
                        </div>
                      </div>
                    </div>
                  </label>
                )}
              </div>

              {/* ── Compatibilité ─────────────────────────── */}
              <div>
                <label style={labelStyle}>Compatible avec</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {[...COMPAT_PRESETS, ...form.compat.filter(c => !COMPAT_PRESETS.some(p => p.toLowerCase() === c.toLowerCase()))].map(t => {
                    const on = hasCompat(t)
                    return (
                      <button key={t} type="button" onClick={() => toggleCompat(t)} aria-pressed={on}
                        style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 11px', borderRadius: 99, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                          border: `1px solid ${on ? 'var(--color-gold)' : 'var(--color-border-strong)'}`,
                          background: on ? 'rgba(245,183,10,0.14)' : 'transparent',
                          color: on ? 'var(--color-gold)' : 'var(--color-muted)' }}>
                        {on && <Check size={12} />} {t}
                      </button>
                    )
                  })}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                  <input value={compatInput} onChange={e => setCompatInput(e.target.value)} maxLength={30}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addCustomCompat() } }}
                    placeholder="Autre (ex : Samsung Galaxy S24)…"
                    style={{ ...inp, flex: 1, padding: '8px 12px', border: '1px solid var(--color-border-strong)', borderRadius: 9 }} />
                  <button type="button" onClick={addCustomCompat} disabled={!compatInput.trim()}
                    style={{ ...btnPrimary, padding: '8px 12px', opacity: compatInput.trim() ? 1 : 0.4 }}>
                    <Plus size={14} /> Ajouter
                  </button>
                </div>
              </div>

              {/* Champs texte */}
              <FRow label="Nom *">
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required style={inp} placeholder="ex: Ventilateur Turbo" />
              </FRow>
              <FRow label="Description">
                <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} style={{ ...inp, resize: 'vertical' }} placeholder="Description courte du produit" />
              </FRow>
              <div className="adm-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <FRow label="Prix (Ar) *">
                  <input value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} type="number" min="0" required style={inp} placeholder="5000" />
                </FRow>
                <FRow label="Stock *">
                  <input value={form.stock} onChange={e => setForm(f => ({ ...f, stock: e.target.value }))} type="number" min="0" required style={inp} placeholder="20" />
                </FRow>
              </div>
              <CategoryPicker
                value={form.category}
                categories={categories}
                onChange={cat => setForm(f => ({ ...f, category: cat }))}
              />

              {/* Message */}
              {msg && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: msg.type === 'ok' ? 'var(--color-success)' : 'var(--color-danger-text)', background: msg.type === 'ok' ? 'rgba(34,197,94,0.08)' : 'rgba(240,82,82,0.08)', border: `1px solid ${msg.type === 'ok' ? 'rgba(34,197,94,0.2)' : 'rgba(240,82,82,0.2)'}`, borderRadius: 9, padding: '8px 12px' }}>
                  {msg.type === 'ok' ? <Check size={12} /> : <AlertCircle size={12} />} {msg.text}
                </div>
              )}

              {/* Actions */}
              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button type="button" onClick={closeModal}
                  style={{ flex: 1, padding: 11, borderRadius: 10, border: '1px solid var(--color-border-strong)', background: 'none', color: 'var(--color-muted)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                  Annuler
                </button>
                <button type="submit" disabled={busy}
                  style={{ ...btnPrimary, flex: 1, justifyContent: 'center', opacity: busy ? 0.7 : 1 }}>
                  {uploading ? `📤 Photo ${uploading.done + 1}/${uploading.total}…` : busy ? '…' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}
    </div>
  )
}

/* Miniature dans le tableau */
function ThumbImg({ images, name, category }) {
  const [err, setErr] = useState(false)
  const s = getCatStyle(category)
  let src = null
  try {
    const arr = typeof images === 'string' ? JSON.parse(images) : images
    src = arr?.[0]?.src || null
  } catch {}
  if (!src || err) {
    return (
      <div style={{ width: 32, height: 32, borderRadius: 7, background: s.bg, border: `1px solid ${s.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Package size={14} color={s.color} />
      </div>
    )
  }
  return (
    <img src={src} alt={name} onError={() => setErr(true)}
      style={{ width: 32, height: 32, borderRadius: 7, objectFit: 'cover', flexShrink: 0, border: `1px solid ${s.border}` }} />
  )
}

function FRow({ label, children }) {
  return (
    <div>
      <label style={labelStyle}>{label}</label>
      <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--color-border-strong)', borderRadius: 10, padding: '10px 12px' }}>{children}</div>
    </div>
  )
}

/* ── Dropdown catégorie — wrapper de AdminDropdown ───────── */
function CategoryPicker({ value, categories, onChange }) {
  const [showNew, setShowNew] = useState(false)
  const [newCat,  setNewCat]  = useState('')

  const options = [
    { value: '', label: '— Aucune catégorie —', dim: true },
    ...(categories.length > 0 ? [{ separator: true }] : []),
    ...categories.map(c => ({ value: c, label: c })),
  ]

  const footer = (close) => {
    const confirm = () => {
      const trimmed = newCat.trim()
      if (!trimmed) return
      onChange(trimmed)
      setNewCat(''); setShowNew(false); close()
    }
    return showNew ? (
      <div style={{ display: 'flex', gap: 6, padding: 10 }}>
        <input autoFocus value={newCat} onChange={e => setNewCat(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirm() } if (e.key === 'Escape') setShowNew(false) }}
          placeholder="Nom de la catégorie…"
          style={{ flex: 1, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(245,183,10,0.3)', borderRadius: 8, padding: '7px 10px', fontSize: 13, color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit' }} />
        <button type="button" onClick={confirm}
          style={{ padding: '7px 12px', borderRadius: 8, background: 'rgba(245,183,10,0.15)', border: '1px solid rgba(245,183,10,0.3)', color: 'var(--color-gold)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
          <Check size={13} />
        </button>
        <button type="button" onClick={() => { setShowNew(false); setNewCat('') }}
          style={{ padding: '7px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--color-border)', color: 'var(--color-muted)', cursor: 'pointer' }}>
          <X size={13} />
        </button>
      </div>
    ) : (
      <button type="button" onClick={() => setShowNew(true)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-gold)', fontSize: 12, fontWeight: 600 }}>
        <Plus size={13} /> Nouvelle catégorie…
      </button>
    )
  }

  return (
    <AdminDropdown
      label="Catégorie"
      value={value}
      options={options}
      onChange={onChange}
      placeholder="— Choisir —"
      onOpen={() => setShowNew(false)}
      footer={footer}
    />
  )
}

const labelStyle = { fontSize: 11, fontWeight: 700, color: 'var(--color-muted)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.07em' }
const inp        = { width: '100%', background: 'none', border: 'none', outline: 'none', fontSize: 13, color: 'var(--color-text)', fontFamily: 'inherit', boxSizing: 'border-box' }
const btnPrimary = { display: 'flex', alignItems: 'center', gap: 7, background: 'var(--color-gold)', color: 'var(--color-on-gold)', border: 'none', borderRadius: 10, padding: '10px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 700 }
const thumbBtn   = { position: 'absolute', width: 24, height: 24, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 7, border: 'none', background: 'rgba(0,0,0,0.6)', color: '#fff', cursor: 'pointer' }
const btnIcon    = { display: 'flex', alignItems: 'center', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--color-border)', borderRadius: 7, padding: '6px', cursor: 'pointer', color: 'var(--color-muted)', transition: 'all 0.15s' }
