import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { createBouquetScene } from './bouquetScene.js';
import './style.css';

const MESSAGE = 'Ten months of us. And countless more to come.';

function App() {
  const host = useRef(null);
  const intro = useRef(null);
  const message = useRef(null);
  const sceneRef = useRef(null);
  const music = useRef(null);
  useEffect(() => {
    const scene = createBouquetScene(host.current, { onMessage: shown => message.current?.classList.toggle('visible', shown) });
    sceneRef.current = scene;
    const begin = () => {
      scene.start();
      intro.current?.classList.add('hidden');
      music.current?.play().catch(() => {});
    };
    intro.current.addEventListener('click', begin);
    return () => {
      intro.current?.removeEventListener('click', begin);
      music.current?.pause();
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);
  const closeMessage = () => { sceneRef.current?.closeMessage(); message.current?.classList.remove('visible'); };
  return <main>
    <div ref={host} className="stage" />
    <audio ref={music} src="/bg_music.mp3" loop preload="auto" />
    <div ref={intro} className="intro"><div className="orb" /><p>Here is a small gift that will last forever, but I’ll give you the real thing soon. For now, it’s virtual.</p><span>click to begin</span></div>
    <div className="hint">Drag to explore <i>·</i> Double-click for a surprise</div>
    <div ref={message} className="message"><div className="message-card"><button className="message-close" type="button" aria-label="Close message" onClick={closeMessage}>×</button><h1>Happy 10th Month</h1><div>♡</div><p>{MESSAGE}</p></div></div>
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
