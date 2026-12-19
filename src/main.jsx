import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { createBouquetScene } from './bouquetScene.js';
import './style.css';

const MESSAGE = 'Ten months of us. And countless more to come.';

function App() {
  const host = useRef(null);
  const intro = useRef(null);
  const message = useRef(null);
  useEffect(() => {
    const scene = createBouquetScene(host.current, { onMessage: shown => message.current?.classList.toggle('visible', shown) });
    const begin = () => { scene.start(); intro.current?.classList.add('hidden'); };
    intro.current.addEventListener('click', begin);
    return () => { intro.current?.removeEventListener('click', begin); scene.dispose(); };
  }, []);
  return <main>
    <div ref={host} className="stage" />
    <div ref={intro} className="intro"><div className="orb" /><p>Something special is waiting for you...</p><span>click to begin</span></div>
    <div className="hint">Drag to explore <i>·</i> Double-click for a surprise</div>
    <div ref={message} className="message"><h1>Happy 10th Month</h1><div>♡</div><p>{MESSAGE}</p></div>
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
