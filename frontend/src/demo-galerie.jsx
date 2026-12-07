/* Démo locale (npm run dev → /demo-galerie.html) : fiche produit avec plusieurs photos */
import React, { useState } from 'react'
import ReactDOM from 'react-dom/client'
import { LazyMotion, domAnimation } from 'framer-motion'
import { ProductModal } from './components/Shop.jsx'
import './index.css'

const demo = {
  id: 0, name: 'Ventilateur refroidisseur téléphone', category: 'Refroidissement',
  price: 45000, stock: 12, description: 'Exemple : 5 photos à faire défiler.',
  images: ['fan-01.jpg', 'fan-02.webp', 'fan-03.jpg', 'fan-04.jpg', 'fan-05.jpg'].map(f => ({ src: `/images/fan/${f}` })),
}

function Demo() {
  const [open, setOpen] = useState(true)
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#07070f' }}>
      <button className="vs-btn" onClick={() => setOpen(true)}>Ouvrir la fiche produit</button>
      {open && <ProductModal product={demo} onClose={() => setOpen(false)} onAdd={() => {}} />}
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <LazyMotion features={domAnimation}><Demo /></LazyMotion>
)
