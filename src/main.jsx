import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBouquetScene } from './bouquetScene.js';
import './style.css';

const MESSAGE = 'Ten months of us. And countless more to come. Till the end of time.';
const PERSONAL_MESSAGE = 'My Dearest Mandyy, Thank you for being my everything. Happy 10th month anniversary!\n\n Though I can\'t give you a bouquet of flowers in person for now, I hope this virtual one will make you smile. I love you so much, my love.';

function App() {
  const host = useRef(null);
  const intro = useRef(null);
  const message = useRef(null);
  const sceneRef = useRef(null);
  const music = useRef(null);
  const trail = useRef(null);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(.55);
  useEffect(() => {
    const scene = createBouquetScene(host.current, { onMessage: shown => message.current?.classList.toggle('visible', shown) });
    sceneRef.current = scene;
    music.current.volume = volume;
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
  useEffect(() => {
    const root = trail.current;
    if (!root) return undefined;
    const dots = [...root.children].map(() => ({ x: -100, y: -100 }));
    const cursor = { x: -100, y: -100 };
    let active = false;
    let raf;
    const move = event => { cursor.x = event.clientX; cursor.y = event.clientY; active = true; };
    const leave = () => { active = false; };
    const animate = () => {
      let lead = cursor;
      dots.forEach((dot, index) => {
        dot.x += (lead.x - dot.x) * (.32 - index * .018);
        dot.y += (lead.y - dot.y) * (.32 - index * .018);
        const element = root.children[index];
        element.style.transform = `translate3d(${dot.x}px, ${dot.y}px, 0)`;
        element.style.opacity = active ? String((1 - index / dots.length) * .72) : '0';
        lead = dot;
      });
      raf = requestAnimationFrame(animate);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerleave', leave);
    raf = requestAnimationFrame(animate);
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerleave', leave); cancelAnimationFrame(raf); };
  }, []);
  const closeMessage = () => { sceneRef.current?.closeMessage(); message.current?.classList.remove('visible'); };
  const toggleMusic = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (music.current) {
      music.current.muted = nextMuted;
      if (!nextMuted) music.current.play().catch(() => {});
    }
  };
  const changeVolume = event => {
    const nextVolume = Number(event.target.value);
    setVolume(nextVolume);
    setMuted(nextVolume === 0);
    if (music.current) {
      music.current.volume = nextVolume;
      music.current.muted = nextVolume === 0;
    }
  };
  return <main>
    <div ref={host} className="stage" />
    <div ref={trail} className="cursor-trail" aria-hidden="true">{Array.from({ length: 9 }, (_, index) => <span key={index} />)}</div>
    <audio ref={music} src="/bg_music.mp3" loop preload="auto" />
    <div ref={intro} className="intro"><div className="orb" /><p>Arranging something special for you...</p><span>click to begin</span></div>
    <div className="hint">Drag to explore <i>·</i> Double-click for a surprise</div>
    <div className="camera-controls" aria-label="Camera presets">
      <button type="button" onClick={() => sceneRef.current?.setCameraPreset('front')}>Front view</button>
      <button type="button" onClick={() => sceneRef.current?.setCameraPreset('close')}>Close-up</button>
      <button type="button" onClick={() => sceneRef.current?.setCameraPreset('full')}>Full bouquet</button>
    </div>
    <div className="music-controls" aria-label="Music controls">
      <button type="button" onClick={toggleMusic}>{muted ? 'Unmute' : 'Mute'}</button>
      <label>Volume <input type="range" min="0" max="1" step=".01" value={muted ? 0 : volume} onChange={changeVolume} /></label>
    </div>
    <div ref={message} className="message"><div className="message-card"><button className="message-close" type="button" aria-label="Close message" onClick={closeMessage}>×</button><h1>Happy 10th Month</h1><div>♡</div><p>{MESSAGE}</p><p className="personal-message">{PERSONAL_MESSAGE}</p></div></div>
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
