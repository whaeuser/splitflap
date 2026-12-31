/**
 * Main Module for Split-Flap Display
 * Initializes and coordinates all modules
 */

import { display } from './display.js';
import { audioSystem } from './audio.js';
import { api } from './api.js';
import { config } from './config.js';
import { pluginManager } from './plugins.js';

/**
 * Toggle sound on/off
 */
window.toggleSound = function() {
    const currentState = audioSystem.isEnabled();
    audioSystem.setEnabled(!currentState);

    const button = document.getElementById('soundToggle');
    if (button) {
        if (!currentState) {
            button.textContent = '🔊 Sound';
            button.classList.remove('muted');
        } else {
            button.textContent = '🔇 Stumm';
            button.classList.add('muted');
        }
    }
};

/**
 * Create iOS audio unlock button
 */
function createAudioUnlockButton() {
    if (navigator.userAgent.includes('Safari') && navigator.userAgent.includes('Mobile')) {
        const button = document.createElement('div');
        button.id = 'ios-audio-unlock';
        button.innerHTML = '🔊 Touch to Enable Sound';
        button.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: linear-gradient(135deg, #ffd700, #ffed4e);
            color: #000;
            padding: 10px 20px;
            border-radius: 25px;
            font-weight: bold;
            cursor: pointer;
            z-index: 1000;
            font-size: 16px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        `;

        button.addEventListener('touchstart', function() {
            audioSystem.init();
            button.style.display = 'none';
        });

        document.body.appendChild(button);

        // Hide button after 10 seconds
        setTimeout(() => {
            if (button.parentNode) {
                button.style.display = 'none';
            }
        }, 10000);
    }
}

/**
 * Show default welcome sequence
 */
function showWelcomeSequence() {
    // Only show if no URL params
    if (!window.location.search) {
        setTimeout(() => {
            display.updateLine(1, 'SPLIT FLAP', 0);
            setTimeout(() => {
                display.updateLine(1, 'BEREIT', 0);
            }, 2000);
        }, 800);
    }
}

/**
 * Reload the page once a day (default 04:00) as a safety net against
 * slow leaks in a 24/7 kiosk session (browser, GPU driver, extensions)
 */
function scheduleNightlyReload(hour = 4) {
    const now = new Date();
    const next = new Date(now);
    next.setHours(hour, 0, 0, 0);
    if (next <= now) {
        next.setDate(next.getDate() + 1);
    }
    setTimeout(() => location.reload(), next.getTime() - now.getTime());
}

/**
 * Initialize the application
 */
function init() {
    console.log('🛩️ Split-Flap Display initializing...');

    // Initialize display
    display.initialize();
    console.log('✓ Display initialized');

    // Initialize audio
    const audioEnabled = audioSystem.tryEnableImmediately();
    if (!audioEnabled) {
        audioSystem.setupUserInteractionListeners();
    }
    console.log('✓ Audio system initialized');

    // Initialize API handlers
    api.initialize();
    console.log('✓ API initialized');

    // Initialize config
    console.log('✓ Configuration system ready');

    // Initialize plugin manager
    console.log('✓ Plugin system ready');

    // Expose to window for external access
    window.splitflapConfig = config;
    window.splitflapPlugins = pluginManager;
    window.splitflapModes = display.modes;

    // Create iOS audio unlock button if needed
    createAudioUnlockButton();

    // Show welcome sequence
    showWelcomeSequence();

    // Daily reload as safety net for 24/7 operation
    scheduleNightlyReload();

    console.log('🚀 Split-Flap Display v2.1 ready!');
    console.log('   ✓ Animation Queue');
    console.log('   ✓ Extended Character Sets (German, French)');
    console.log('   ✓ Display Modes (Scrolling, Marquee, Blink)');
    console.log('   ✓ Plugin System');
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

// Show the mouse pointer only for 3 s after it really moved. Browsers also fire
// mousemove when only the page below the pointer changes, hence the comparison.
let pointerTimer, pointerAt;
document.addEventListener('mousemove', (e) => {
    const at = `${e.screenX},${e.screenY}`;
    const moved = pointerAt !== undefined && at !== pointerAt;
    pointerAt = at;
    if (!moved) return;
    document.documentElement.classList.add('mouse-active');
    clearTimeout(pointerTimer);
    pointerTimer = setTimeout(() => document.documentElement.classList.remove('mouse-active'), 3000);
});
