import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createBouquetScene } from './bouquetScene.js';
import './style.css';

const MESSAGE = 'Ten months of us. And countless more to come.';
const PERSONAL_MESSAGE = 'Add your personal message here.';

function App() {
  const host = useRef(null);
  const intro = useRef(null);
  const message = useRef(null);
  const sceneRef = useRef(null);
  const music = useRef(null);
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
