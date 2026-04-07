/**
 * Mufiz Aura JavaScript logic
 * Real-time hand tracking with MediaPipe and Custom Canvas effects.
 */

const videoElement = document.getElementById('input-video');
const canvasElement = document.getElementById('output-canvas');
const canvasCtx = canvasElement.getContext('2d');
const loadingSpinner = document.getElementById('loading-spinner');
const loadingText = document.getElementById('loading-text');
const startBtn = document.getElementById('start-btn');
const startOverlay = document.getElementById('start-overlay');
const toggleCamBtn = document.getElementById('toggle-camera');
const fullscreenBtn = document.getElementById('fullscreen-btn');

// --- State and Config ---
let showCameraView = true;
let hands;
let camera;
let currentResults = null;

// Interaction History for Trails
const trailPoints = [];
const MAX_TRAIL_LEN = 15;

// Design configuration
const COLORS = {
    left: '#ff007f', // Magenta
    right: '#00f2ff', // Cyan
    string: 'rgba(255, 255, 255, 0.25)',
    glow: 'rgba(255, 255, 255, 0.1)'
};

// --- Initialization ---

function init() {
    setupCanvas();
    setupHands();
    setupEventListeners();
    animate();
}

function setupCanvas() {
    const resizeCanvas = () => {
        canvasElement.width = window.innerWidth;
        canvasElement.height = window.innerHeight;
    };
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
}

function setupHands() {
    hands = new Hands({
        locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
        }
    });

    hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.7,
        minTrackingConfidence: 0.7
    });

    hands.onResults(onResults);
}

function setupEventListeners() {
    startBtn.addEventListener('click', () => {
        startOverlay.classList.add('fade-out');
        startCamera();
    });

    toggleCamBtn.addEventListener('click', () => {
        showCameraView = !showCameraView;
        toggleCamBtn.innerText = showCameraView ? 'Disable Camera View' : 'Enable Camera View';
    });

    fullscreenBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
            fullscreenBtn.innerText = 'Exit Fullscreen';
        } else {
            document.exitFullscreen();
            fullscreenBtn.innerText = 'Fullscreen';
        }
    });
}

async function startCamera() {
    try {
        camera = new Camera(videoElement, {
            onFrame: async () => {
                await hands.send({ image: videoElement });
            },
            width: 1280,
            height: 720
        });
        
        await camera.start();
        loadingText.innerText = 'AI Engine Online';
        loadingSpinner.style.display = 'none';
    } catch (err) {
        console.error('Camera initialization failed:', err);
        loadingText.innerText = 'Camera Error: Please check permissions';
        loadingSpinner.style.borderColor = 'red';
    }
}

function onResults(results) {
    currentResults = results;
}

// --- Rendering & Animation ---

function animate() {
    drawFrame();
    requestAnimationFrame(animate);
}

function drawFrame() {
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

    if (showCameraView && currentResults && currentResults.image) {
        canvasCtx.globalAlpha = 0.3; // Dim the background
        canvasCtx.drawImage(currentResults.image, 0, 0, canvasElement.width, canvasElement.height);
        canvasCtx.globalAlpha = 1.0;
    } else {
        // Draw deep space background if no camera view
        const gradient = canvasCtx.createRadialGradient(
            canvasElement.width / 2, canvasElement.height / 2, 0,
            canvasElement.width / 2, canvasElement.height / 2, canvasElement.width
        );
        gradient.addColorStop(0, '#10101a');
        gradient.addColorStop(1, '#050508');
        canvasCtx.fillStyle = gradient;
        canvasCtx.fillRect(0, 0, canvasElement.width, canvasElement.height);
    }

    if (currentResults && currentResults.multiHandLandmarks) {
        // Update Trails
        currentResults.multiHandLandmarks.forEach((landmarks, hIdx) => {
            const isLeft = currentResults.multiHandedness[hIdx].label === 'Left';
            const color = isLeft ? COLORS.left : COLORS.right;
            
            // Track index fingertip (8) for trail
            const tip = landmarks[8];
            trailPoints.push({
                x: tip.x * canvasElement.width,
                y: tip.y * canvasElement.height,
                color,
                life: 1.0
            });
        });

        // Draw Trails
        drawTrails();

        if (currentResults.multiHandLandmarks.length === 2) {
            drawConnectionsBetweenHands(currentResults.multiHandLandmarks);
        }

        for (let i = 0; i < currentResults.multiHandLandmarks.length; i++) {
            const landmarks = currentResults.multiHandLandmarks[i];
            const classification = currentResults.multiHandedness[i];
            const isLeft = classification.label === 'Left';
            const color = isLeft ? COLORS.left : COLORS.right;

            drawHandNodes(landmarks, color);
        }
    }

    // Cleanup old trail points
    if (trailPoints.length > 500) trailPoints.splice(0, 100);

    canvasCtx.restore();
}

function drawTrails() {
    trailPoints.forEach((p, idx) => {
        p.life -= 0.02;
        if (p.life <= 0) return;

        canvasCtx.globalAlpha = p.life * 0.5;
        canvasCtx.fillStyle = p.color;
        canvasCtx.beginPath();
        canvasCtx.arc(p.x, p.y, 2 * p.life, 0, Math.PI * 2);
        canvasCtx.fill();
    });
    canvasCtx.globalAlpha = 1.0;
}

function drawHandNodes(landmarks, color) {
    canvasCtx.shadowBlur = 15;
    canvasCtx.shadowColor = color;
    
    landmarks.forEach((landmark, index) => {
        const x = landmark.x * canvasElement.width;
        const y = landmark.y * canvasElement.height;
        
        // Draw glow
        canvasCtx.fillStyle = color;
        canvasCtx.beginPath();
        canvasCtx.arc(x, y, 4, 0, 2 * Math.PI);
        canvasCtx.fill();

        // Draw core white node for a more technical look
        canvasCtx.fillStyle = '#fff';
        canvasCtx.beginPath();
        canvasCtx.arc(x, y, 1.5, 0, 2 * Math.PI);
        canvasCtx.fill();
    });
}

function drawConnectionsBetweenHands(multiLandmarks) {
    const hand1 = multiLandmarks[0];
    const hand2 = multiLandmarks[1];

    canvasCtx.beginPath();
    canvasCtx.strokeStyle = COLORS.string;
    canvasCtx.lineWidth = 0.5;

    // Define key points to connect (fingertips primarily for aesthetic "strings")
    const keyPoints = [0, 4, 8, 12, 16, 20]; // Wrist + Fingertips
    
    // Create a web of connections
    keyPoints.forEach(p1Idx => {
        const p1 = hand1[p1Idx];
        const x1 = p1.x * canvasElement.width;
        const y1 = p1.y * canvasElement.height;

        keyPoints.forEach(p2Idx => {
            const p2 = hand2[p2Idx];
            const x2 = p2.x * canvasElement.width;
            const y2 = p2.y * canvasElement.height;

            // Optional: physics-like behavior (curvature)
            drawCurvedLink(x1, y1, x2, y2);
        });
    });
    
    canvasCtx.stroke();
}

function drawCurvedLink(x1, y1, x2, y2) {
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    
    // Add a slight "gravity/tension" sag
    const dist = Math.hypot(x2 - x1, y2 - y1);
    
    // Time-based wave effect for a "vibrant/shifting" feel
    const time = Date.now() / 1000;
    const wave = Math.sin(time * 2 + dist / 100) * 15;
    
    canvasCtx.moveTo(x1, y1);
    canvasCtx.quadraticCurveTo(midX, midY + wave, x2, y2);
}

// Start initialization
init();
