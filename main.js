import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// --- Basic Setup ---
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.z = 100;
let introComplete = false;
const introStartTime = Date.now();

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('visualizer-canvas'), antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);

// --- Post-processing ---
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.5, 0.4, 0.85);
bloomPass.threshold = 0;
bloomPass.strength = 0.8;
bloomPass.radius = 0;
composer.addPass(bloomPass);

const distortionShader = {
  uniforms: {
    'tDiffuse': { value: null },
    'u_time': { value: 0.0 },
    'u_distort': { value: 0.1 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float u_time;
    uniform float u_distort;
    varying vec2 vUv;

    void main() {
        vec2 uv = vUv;
        float angle = atan(uv.y - 0.5, uv.x - 0.5);
        float radius = length(uv - 0.5);
        uv.x += cos(angle * 4.0 + u_time * 2.0) * u_distort * radius;
        uv.y += sin(angle * 4.0 + u_time * 2.0) * u_distort * radius;
        gl_FragColor = texture2D(tDiffuse, uv);
    }
  `
};
const distortionPass = new ShaderPass(distortionShader);
composer.addPass(distortionPass);

// Kaleidoscope post-processing shader
const kaleidoShader = {
  uniforms: {
    'tDiffuse': { value: null },
    'u_segments': { value: 8.0 },
    'u_strength': { value: 0.6 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float u_segments;
    uniform float u_strength;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5);
      vec2 p = vUv - center;
      float r = length(p);
      float a = atan(p.y, p.x);
      float tau = 6.28318530718;
      float sector = tau / max(u_segments, 1.0);

      // Mirror angle into a single wedge
      a = mod(a, sector);
      if (a > sector * 0.5) {
        a = sector - a;
      }

      vec2 kaleidoUV = vec2(cos(a), sin(a)) * r + center;
      vec4 orig = texture2D(tDiffuse, vUv);
      vec4 kale = texture2D(tDiffuse, kaleidoUV);

      gl_FragColor = mix(orig, kale, clamp(u_strength, 0.0, 1.0));
    }
  `
};
const kaleidoPass = new ShaderPass(kaleidoShader);
kaleidoPass.enabled = false;
composer.addPass(kaleidoPass);

// --- Mouse Interaction ---
const mouse = new THREE.Vector2(0,0);
window.addEventListener('mousemove', (event) => {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = - (event.clientY / window.innerHeight) * 2 + 1;
});

// --- Visualizer Objects ---
let analyser;
const fftSize = 2048;
const dataArray = new Uint8Array(fftSize / 2);

// Visualizer 1: Warp Plane
const planeMaterial = new THREE.ShaderMaterial({
    uniforms: {
        u_time: { value: 0.0 },
        u_loudness: { value: 0.0 },
        u_color1: { value: new THREE.Color('#ff00ff') },
        u_color2: { value: new THREE.Color('#00ffff') },
        u_mouse: { value: new THREE.Vector2(0,0) },
    },
    vertexShader: `
        uniform float u_time;
        uniform float u_loudness;
        uniform vec2 u_mouse;
        varying float v_loudness;
        varying vec2 vUv;

        void main() {
            v_loudness = u_loudness;
            vUv = uv;
            vec3 pos = position;
            
            // Mouse displacement
            float dist = length(uv - (u_mouse * 0.5 + 0.5));
            float strength = smoothstep(0.5, 0.0, dist);

            pos.z += sin(pos.x * 10.0 + u_time) * u_loudness * 0.5;
            pos.z += cos(pos.y * 10.0 + u_time) * u_loudness * 0.5;
            pos.z += strength * 0.2; // Add mouse effect

            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
    `,
    fragmentShader: `
        uniform vec3 u_color1;
        uniform vec3 u_color2;
        uniform float u_time;
        varying float v_loudness;
        void main() {
            float mix_val = smoothstep(0.0, 0.5, v_loudness);
            gl_FragColor = vec4(mix(u_color1, u_color2, mix_val), 1.0);
        }
    `
});

const planeGeometry = new THREE.PlaneGeometry(3, 3, 128, 128);
const plane = new THREE.Mesh(planeGeometry, planeMaterial);

// Visualizer 2: Particle Galaxy
const particlesMaterial = new THREE.ShaderMaterial({
    uniforms: {
        u_time: { value: 0.0 },
        u_loudness: { value: 0.0 },
        u_color1: { value: new THREE.Color('#ff00ff') },
        u_color2: { value: new THREE.Color('#00ffff') },
        u_mouse: { value: new THREE.Vector2(0,0) },
    },
    vertexShader: `
        uniform float u_time;
        uniform float u_loudness;
        uniform vec2 u_mouse;
        attribute float size;
        varying vec3 vColor;
        
        void main() {
            vColor = color;
            vec3 pos = position;
            float spiral_angle = atan(pos.x, pos.y) * 4.0;
            float t = u_time * 0.2;
            pos.z += sin(spiral_angle + t) * 0.2;

            // Mouse interaction - push particles away
            float mouse_dist = length(pos.xy - u_mouse * 2.5);
            float push_strength = smoothstep(1.5, 0.0, mouse_dist);
            pos.xy += normalize(pos.xy - u_mouse * 2.5) * push_strength * 0.5;

            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
            gl_PointSize = size * (1.0 + u_loudness * 5.0);
        }
    `,
    fragmentShader: `
        uniform vec3 u_color1;
        uniform vec3 u_color2;
        varying vec3 vColor;
        void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if(d > 0.5) discard;
            gl_FragColor = vec4(mix(u_color1, u_color2, vColor.x), 1.0);
        }
    `,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    vertexColors: true
});

const particleCount = 20000;
const particlesGeometry = new THREE.BufferGeometry();
const positions = new Float32Array(particleCount * 3);
const colors = new Float32Array(particleCount * 3);
const sizes = new Float32Array(particleCount);

for (let i = 0; i < particleCount; i++) {
    const i3 = i * 3;
    const radius = Math.random() * 2.5;
    const angle = Math.random() * Math.PI * 2;
    positions[i3] = radius * Math.cos(angle);
    positions[i3 + 1] = radius * Math.sin(angle);
    positions[i3 + 2] = (Math.random() - 0.5) * 2.0;

    sizes[i] = Math.random() * 5.0 + 2.0;

    colors[i3] = Math.random();
    colors[i3 + 1] = Math.random();
    colors[i3 + 2] = Math.random();
}
particlesGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
particlesGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
particlesGeometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

const particles = new THREE.Points(particlesGeometry, particlesMaterial);

// Visualizer 3: Wave Tunnel (audio + mouse reactive)
const tunnelMaterial = new THREE.ShaderMaterial({
    uniforms: {
        u_time: { value: 0.0 },
        u_loudness: { value: 0.0 },
        u_color1: { value: new THREE.Color('#ff00ff') },
        u_color2: { value: new THREE.Color('#00ffff') },
        u_mouse: { value: new THREE.Vector2(0,0) },
    },
    vertexShader: `
        uniform float u_time;
        uniform float u_loudness;
        varying vec2 vUv;
        void main() {
            vUv = uv;
            vec3 pos = position;
            float r = length(uv - 0.5);
            pos.z += (sin(10.0*r - u_time*4.0) * 0.5 + cos(20.0*uv.x + u_time*2.0)*0.2) * (0.3 + u_loudness);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
    `,
    fragmentShader: `
        uniform vec3 u_color1;
        uniform vec3 u_color2;
        uniform float u_time;
        uniform float u_loudness;
        uniform vec2 u_mouse;
        varying vec2 vUv;
        void main() {
            vec2 p = vUv - 0.5;
            float angle = atan(p.y, p.x);
            float rings = sin(length(p)*25.0 - u_time*6.0);
            float mouseGlow = 1.0 - smoothstep(0.0, 0.35, length(vUv - (u_mouse*0.5 + 0.5)));
            float m = clamp(0.5 + 0.5*rings + mouseGlow*0.5 + u_loudness, 0.0, 1.0);
            vec3 col = mix(u_color1, u_color2, m);
            gl_FragColor = vec4(col, 1.0);
        }
    `
});
const tunnel = new THREE.Mesh(new THREE.PlaneGeometry(3, 3, 256, 256), tunnelMaterial);

// Visualizer 4: Ripple Field (audio + mouse reactive)
const rippleMaterial = new THREE.ShaderMaterial({
    uniforms: {
        u_time: { value: 0.0 },
        u_loudness: { value: 0.0 },
        u_color1: { value: new THREE.Color('#ff00ff') },
        u_color2: { value: new THREE.Color('#00ffff') },
        u_mouse: { value: new THREE.Vector2(0,0) },
    },
    vertexShader: `
        uniform float u_time;
        uniform float u_loudness;
        uniform vec2 u_mouse;
        varying float vRipple;
        varying vec2 vUv;
        void main() {
            vUv = uv;
            vec3 pos = position;
            vec2 m = (u_mouse*0.5 + 0.5);
            float d = length(uv - m);
            float ripple = sin((d*25.0 - u_time*6.0) + u_loudness*10.0);
            pos.z += ripple * 0.4;
            vRipple = ripple;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
    `,
    fragmentShader: `
        uniform vec3 u_color1;
        uniform vec3 u_color2;
        varying float vRipple;
        void main() {
            float t = 0.5 + 0.5*vRipple;
            gl_FragColor = vec4(mix(u_color1, u_color2, t), 1.0);
        }
    `
});
const ripple = new THREE.Mesh(new THREE.PlaneGeometry(3, 3, 256, 256), rippleMaterial);

// --- Active Visualizer ---
let activeVisualizer = plane;
scene.add(activeVisualizer);
let activeMaterial = planeMaterial;

// --- Audio Setup ---
const startAudio = async () => {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = fftSize;
        const source = audioContext.createMediaStreamSource(stream);
        source.connect(analyser);
    } catch (err) {
        console.error('Error accessing microphone:', err);
        alert('Se necesita acceso al micrófono para el visualizador. Por favor, refresca y permite el acceso.');
    }
};
startAudio();

// --- Clock and Weather ---
const clockDiv = document.getElementById('clock');
const weatherDiv = document.getElementById('weather');

let clockStyleIndex = 0;
const clockStyles = ['clock-style-1', 'clock-style-2', 'clock-style-3'];

function applyClockStyle() {
    clockStyles.forEach(cls => clockDiv.classList.remove(cls));
    clockDiv.classList.add(clockStyles[clockStyleIndex]);
}

clockDiv.addEventListener('click', () => {
    clockStyleIndex = (clockStyleIndex + 1) % clockStyles.length;
    applyClockStyle();
});

function updateClock() {
    const now = new Date();
    clockDiv.textContent = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

async function updateWeather() {
    try {
        const response = await fetch('https://wttr.in/auto?format=j1');
        if (!response.ok) throw new Error('Weather data not available');
        const data = await response.json();
        const current = data.current_condition[0];
        weatherDiv.textContent = `${current.temp_C}°C, ${current.weatherDesc[0].value}`;
    } catch (error) {
        console.error("Failed to fetch weather:", error);
        weatherDiv.textContent = 'Clima no disponible';
    }
}

updateClock();
updateWeather();
applyClockStyle();
setInterval(updateClock, 1000);
setInterval(updateWeather, 15 * 60 * 1000); // Update every 15 minutes

// --- Controls ---
const controls = document.getElementById('controls-container');
document.getElementById('color1').addEventListener('input', (e) => {
    const color = new THREE.Color(e.target.value);
    planeMaterial.uniforms.u_color1.value = color;
    particlesMaterial.uniforms.u_color1.value = color;
    tunnelMaterial.uniforms.u_color1.value = color;
    rippleMaterial.uniforms.u_color1.value = color;
});
document.getElementById('color2').addEventListener('input', (e) => {
    const color = new THREE.Color(e.target.value);
    planeMaterial.uniforms.u_color2.value = color;
    particlesMaterial.uniforms.u_color2.value = color;
    tunnelMaterial.uniforms.u_color2.value = color;
    rippleMaterial.uniforms.u_color2.value = color;
});
document.getElementById('bloom').addEventListener('input', (e) => bloomPass.strength = parseFloat(e.target.value));
document.getElementById('distortion').addEventListener('input', (e) => distortionPass.uniforms.u_distort.value = parseFloat(e.target.value));

document.getElementById('visualizer-select').addEventListener('change', (e) => {
    scene.remove(activeVisualizer);
    switch (e.target.value) {
        case 'plane':
            activeVisualizer = plane;
            activeMaterial = planeMaterial;
            break;
        case 'particles':
            activeVisualizer = particles;
            activeMaterial = particlesMaterial;
            break;
        case 'tunnel':
            activeVisualizer = tunnel;
            activeMaterial = tunnelMaterial;
            break;
        case 'ripple':
            activeVisualizer = ripple;
            activeMaterial = rippleMaterial;
            break;
    }
    scene.add(activeVisualizer);
});

// Kaleidoscope controls
const kaleidoToggle = document.getElementById('kaleido-toggle');
const kaleidoStrengthInput = document.getElementById('kaleido-strength');
const kaleidoSegmentsInput = document.getElementById('kaleido-segments');

kaleidoToggle.addEventListener('change', (e) => {
    kaleidoPass.enabled = e.target.checked;
});

kaleidoStrengthInput.addEventListener('input', (e) => {
    kaleidoPass.uniforms.u_strength.value = parseFloat(e.target.value);
});

kaleidoSegmentsInput.addEventListener('input', (e) => {
    kaleidoPass.uniforms.u_segments.value = parseFloat(e.target.value);
});

// Dynamic color controls
const dynamicColorsCheckbox = document.getElementById('dynamic-colors');
const colorSpeedInput = document.getElementById('color-speed');
let dynamicColorsEnabled = false;
let colorSpeed = parseFloat(colorSpeedInput.value);

dynamicColorsCheckbox.addEventListener('change', (e) => {
    dynamicColorsEnabled = e.target.checked;
});
colorSpeedInput.addEventListener('input', (e) => {
    colorSpeed = parseFloat(e.target.value);
});

// Show/hide controls
let hideTimeout;
function showControls() {
    controls.style.opacity = '1';
    clearTimeout(hideTimeout);
    hideTimeout = setTimeout(() => {
        controls.style.opacity = '0';
    }, 3000);
}
window.addEventListener('mousemove', showControls);
showControls(); // Show on load

// --- YouTube mini / full toggle (simple iframe) ---
const youtubeContainer = document.getElementById('youtube-container');
const youtubeToggle = document.getElementById('youtube-toggle');
const youtubeMini = document.getElementById('youtube-mini-player');
const youtubeIframe = document.getElementById('youtube-full');
const youtubeSearchType = document.getElementById('youtube-search-type');
const youtubeSearchInput = document.getElementById('youtube-search-input');
const youtubeSearchBtn = document.getElementById('youtube-search-btn');

youtubeToggle.addEventListener('click', () => {
    youtubeContainer.classList.toggle('collapsed');
    const isCollapsed = youtubeContainer.classList.contains('collapsed');
    youtubeToggle.textContent = isCollapsed ? 'Abrir YouTube' : 'Cerrar YouTube';
});

youtubeMini.addEventListener('click', () => {
    youtubeContainer.classList.remove('collapsed');
    youtubeToggle.textContent = 'Cerrar YouTube';
});

// YouTube search handler
function buildEmbedFromLink(link) {
    try {
        // Normalize URL
        const url = new URL(link.trim());
        if (url.hostname.includes('youtu.be')) {
            const id = url.pathname.replace('/', '');
            return `https://www.youtube.com/embed/${id}?autoplay=1&mute=1`;
        }
        if (url.searchParams.get('v')) {
            const id = url.searchParams.get('v');
            return `https://www.youtube.com/embed/${id}?autoplay=1&mute=1`;
        }
        return link;
    } catch (_) {
        return link;
    }
}

youtubeSearchBtn.addEventListener('click', () => {
    const value = youtubeSearchInput.value.trim();
    if (!value) return;

    const mode = youtubeSearchType.value;
    if (mode === 'link') {
        const src = buildEmbedFromLink(value);
        youtubeIframe.src = src;
    } else {
        // Search by name: open YouTube search page with full interface
        const query = encodeURIComponent(value);
        youtubeIframe.src = `https://www.youtube.com/results?search_query=${query}`;
    }
});

// --- Subtitles via microphone (Web Speech API) ---
const subtitlesDiv = document.getElementById('subtitles');
const subtitleToggleBtn = document.getElementById('subtitle-toggle');
const subtitleSizeInput = document.getElementById('subtitle-size');
const subtitleFontSelect = document.getElementById('subtitle-font');
const subtitlePositionSelect = document.getElementById('subtitle-position');
const subtitleAnimationSelect = document.getElementById('subtitle-animation');

// Water drop sound
const waterSoundEl = document.getElementById('water-sound');
function playWaterSound() {
    if (!waterSoundEl) return;
    try {
        const s = waterSoundEl.cloneNode(true);
        s.volume = 0.5;
        s.play().catch(() => {});
    } catch (_) {}
}

// Global click sound
document.addEventListener('click', () => {
    playWaterSound();
}, false);

let recognition = null;
let subtitlesEnabled = true;

function applySubtitleStyles() {
    // Size
    const size = parseInt(subtitleSizeInput.value, 10) || 20;
    subtitlesDiv.style.fontSize = size + 'px';

    // Font
    subtitlesDiv.style.fontFamily = subtitleFontSelect.value;

    // Position
    subtitlesDiv.classList.remove('pos-top', 'pos-middle', 'pos-bottom');
    subtitlesDiv.classList.add(subtitlePositionSelect.value);

    // Animation
    subtitlesDiv.classList.remove('anim-fade', 'anim-slide', 'anim-zoom', 'anim-none');
    subtitlesDiv.classList.add(subtitleAnimationSelect.value);
}

// Initial subtitle style application
applySubtitleStyles();

// Subtitle controls events
subtitleSizeInput.addEventListener('input', applySubtitleStyles);
subtitleFontSelect.addEventListener('change', applySubtitleStyles);
subtitlePositionSelect.addEventListener('change', applySubtitleStyles);
subtitleAnimationSelect.addEventListener('change', applySubtitleStyles);

function startSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        console.warn('SpeechRecognition no soportado en este navegador.');
        return;
    }
    if (recognition) {
        return;
    }
    recognition = new SpeechRecognition();
    recognition.lang = 'es-ES';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
        if (!subtitlesEnabled) return;
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const transcript = event.results[i][0].transcript.trim();
            if (event.results[i].isFinal) {
                finalText += transcript + ' ';
            } else {
                interim += transcript + ' ';
            }
        }
        const text = (finalText || interim).trim();
        if (text.length > 0) {
            subtitlesDiv.textContent = text;
            subtitlesDiv.classList.add('visible');
            playWaterSound();
        } else {
            subtitlesDiv.textContent = '';
            subtitlesDiv.classList.remove('visible');
        }
    };

    recognition.onerror = (e) => {
        console.warn('SpeechRecognition error:', e.error);
    };

    recognition.onend = () => {
        // Attempt to restart for continuous subtitles if enabled
        if (subtitlesEnabled) {
            try { recognition.start(); } catch (_) {}
        }
    };

    try { recognition.start(); } catch (_) {}
}

subtitleToggleBtn.addEventListener('click', () => {
    subtitlesEnabled = !subtitlesEnabled;
    if (subtitlesEnabled) {
        subtitleToggleBtn.textContent = 'Subtítulos ON';
        subtitlesDiv.style.display = 'block';
        startSpeechRecognition();
    } else {
        subtitleToggleBtn.textContent = 'Subtítulos OFF';
        subtitlesDiv.classList.remove('visible');
        subtitlesDiv.textContent = '';
        subtitlesDiv.style.display = 'none';
        if (recognition) {
            try { recognition.stop(); } catch (_) {}
        }
    }
});

// Start recognition initially
startSpeechRecognition();

// --- Animation Loop ---
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);

    const delta = clock.getDelta();
    const time = clock.getElapsedTime();
    
    // Intro animation
    if (!introComplete) {
        const elapsed = (Date.now() - introStartTime) / 2000; // 2 second intro
        camera.position.z = THREE.MathUtils.lerp(100, 2, Math.min(1.0, elapsed * elapsed));
        if (elapsed >= 1.0) {
             introComplete = true;
             camera.position.z = 2; // Snap to final position
        }
    }

    // Dynamic color cycling
    if (dynamicColorsEnabled) {
        const t = time * (colorSpeed || 0.5);
        const h1 = (t % 1);
        const h2 = ((t + 0.2) % 1);
        const c1 = new THREE.Color().setHSL(h1, 1.0, 0.5);
        const c2 = new THREE.Color().setHSL(h2, 1.0, 0.5);
        planeMaterial.uniforms.u_color1.value.copy(c1);
        planeMaterial.uniforms.u_color2.value.copy(c2);
        particlesMaterial.uniforms.u_color1.value.copy(c1);
        particlesMaterial.uniforms.u_color2.value.copy(c2);
        tunnelMaterial.uniforms.u_color1.value.copy(c1);
        tunnelMaterial.uniforms.u_color2.value.copy(c2);
        rippleMaterial.uniforms.u_color1.value.copy(c1);
        rippleMaterial.uniforms.u_color2.value.copy(c2);
    }

    activeMaterial.uniforms.u_time.value = time;
    distortionPass.uniforms.u_time.value = time;
    activeMaterial.uniforms.u_mouse.value.lerp(mouse, 0.1);

    if (analyser) {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
        }
        const average = sum / dataArray.length;
        const loudness = Math.max(0, Math.min(1, (average - 30) / 70)); // Normalize
        
        // Smooth the loudness value
        activeMaterial.uniforms.u_loudness.value += (loudness - activeMaterial.uniforms.u_loudness.value) * 0.1;
    }
    
    activeVisualizer.rotation.z = time * 0.05;

    composer.render(delta);
}

// --- Window Resize ---
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
});

animate();