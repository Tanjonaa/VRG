/* Helpers produit partagés par la vitrine (accueil) — même logique que le catalogue */

/* images arrive soit en chaîne JSON (API admin), soit déjà parsé (API publique) */
export function parseImages(raw) {
  if (Array.isArray(raw)) return raw
  try { const a = JSON.parse(raw || '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}

export const firstImage = (p) => parseImages(p?.images)[0]?.src || null

export const isPromo = (p) => Number(p?.promo_active) === 1 && Number(p?.promo_percent) > 0

export const finalPrice = (p) =>
  isPromo(p) ? Math.round(p.price * (1 - p.promo_percent / 100)) : Number(p.price)

const WEEK = 7 * 86400000
export const isNew = (p) => !!p?.created_at && Date.now() - new Date(p.created_at).getTime() < WEEK

export const fmtAr = (n) => `${Number(n || 0).toLocaleString('fr-FR')} Ar`

/* Objet panier — identique au catalogue (prix promo appliqué) */
export function toCartItem(p) {
  const promo = isPromo(p)
  return {
    id:             p.id,
    name:           p.name,
    price:          finalPrice(p),
    original_price: promo ? p.price : null,
    promo_percent:  promo ? p.promo_percent : null,
    image:          firstImage(p),
    images:         p.images,
  }
}

/* Liste des produits publics — un seul fetch partagé par toutes les sections */
let _products = null
export function fetchProducts() {
  if (!_products) {
    _products = fetch('/api/products')
      .then(r => r.json())
      .then(d => (Array.isArray(d) ? d : []))
      .catch(() => { _products = null; return [] })
  }
  return _products
}

export function parseJSONSetting(raw, fallback) {
  try { return raw ? { ...fallback, ...JSON.parse(raw) } : fallback } catch { return fallback }
}

/* Tags de compatibilité proposés dans l'admin (on peut aussi en saisir d'autres) */
export const COMPAT_PRESETS = [
  'iPhone', 'Android', 'iPad', 'Tablette Android', 'PC', 'Mac',
  'PS4', 'PS5', 'Xbox', 'Nintendo Switch', 'Universel',
]

/* Les tags prédéfinis reprennent leur écriture officielle, même saisis autrement */
const CANON = new Map(COMPAT_PRESETS.map(t => [t.toLowerCase(), t]))
export const canonCompat = (t) => CANON.get(String(t).toLowerCase()) || t

export function parseCompat(raw) {
  let a = raw
  if (!Array.isArray(a)) { try { a = JSON.parse(raw || '[]') } catch { a = [] } }
  return Array.isArray(a) ? a.filter(Boolean).map(canonCompat) : []
}

/* URL produit « pro » : /produit/<nom-du-produit>-<id> (ex. /produit/powerbank-20000mah-2).
   Le nom rend le lien lisible et améliore le SEO ; l'id final garantit un lien
   unique et stable même si le nom change. Même logique côté backend (index.js). */
export const slugify = (s) => String(s || '')
  .replace(/(\d)[\s  ]+(?=\d)/g, '$1')   // « 20 000 » → « 20000 »
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  .slice(0, 80).replace(/-+$/, '')

export const productPath = (p) => {
  const s = slugify(p?.name)
  return `/produit/${s ? `${s}-` : ''}${p?.id}`
}

/* Accepte /produit/<slug>-<id> et les anciens liens /produit/<id> */
export const productIdFromPath = (path) => {
  const m = String(path || '').match(/^\/produit\/(?:[^/]*-)?(\d+)\/?$/)
  return m ? Number(m[1]) : null
}
