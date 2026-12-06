/**
 * API Module for Split-Flap Display
 * Handles URL parameters, server polling, PostMessage, and JavaScript API
 */

import { display } from './display.js';
import { audioSystem } from './audio.js';
import { config } from './config.js';

/**
 * Extract per-line colors from a command/params object. Accepts either
 * `colors: [...]` or `color1`..`color6`. Returns null if none are given.
 */
function extractColors(data, get = (key) => data[key]) {
    if (Array.isArray(get('colors'))) return get('colors').slice(0, 6);
    const colors = [1, 2, 3, 4, 5, 6].map(i => get(`color${i}`) || null);
    return colors.some(Boolean) ? colors : null;
}

class API {
    constructor() {
        this.pollingInterval = 500; // ms
        this.pollingActive = false;
        this.pollErrorCount = 0;
        this.websocket = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 2000; // ms
        this.useWebSocket = true; // Try WebSocket first
        this.heartbeatInterval = null;
    }

    /**
     * Initialize API handlers
     */
    initialize() {
        this.handleURLParams();
        this.setupPostMessageAPI();
        this.setupJavaScriptAPI();
        this.connectToServer();
    }

    /**
     * Handle URL parameters
     */
    handleURLParams() {
        const params = new URLSearchParams(window.location.search);

        // Check sound parameter
        if (params.has('sound')) {
            const soundParam = params.get('sound').toLowerCase();
            const soundEnabled = soundParam !== 'false' && soundParam !== '0' && soundParam !== 'off';
            audioSystem.setEnabled(soundEnabled);

            // Update sound toggle button if it exists
            const soundToggle = document.getElementById('soundToggle');
            if (soundToggle) {
                soundToggle.textContent = soundEnabled ? '🔊 Sound' : '🔇 Stumm';
                soundToggle.classList.toggle('muted', !soundEnabled);
            }
        }

        // Handle display content
        if (params.has('line1') || params.has('line2') || params.has('line3') ||
            params.has('line4') || params.has('line5') || params.has('line6')) {
            const line1 = params.get('line1') || '';
            const line2 = params.get('line2') || '';
            const line3 = params.get('line3') || '';
            const line4 = params.get('line4') || '';
            const line5 = params.get('line5') || '';
            const line6 = params.get('line6') || '';

            const colors = extractColors(params, (key) => params.get(key));

            setTimeout(() => {
                display.setDisplay(line1, line2, line3, line4, line5, line6, colors);
            }, 1000);
        } else if (params.has('demo')) {
            setTimeout(() => {
                display.startDemo();
            }, 1000);
        } else if (params.has('clear')) {
            setTimeout(() => {
                display.clear();
            }, 1000);
        } else if (params.has('datetime')) {
            setTimeout(() => {
                display.startDateTimeMode();
            }, 1000);
        }
    }

    /**
     * Connect to server (try WebSocket first, fallback to polling)
     */
    connectToServer() {
        if (this.useWebSocket) {
            this.connectWebSocket();
        } else if (!this.pollingActive) {
            // Guard: onerror and onclose both fall back here — without the
            // check a single WebSocket failure spawns two parallel poll loops
            this.pollingActive = true;
            this.pollCommands();
        }
    }

    /**
     * Connect via WebSocket
     */
    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;

        console.log('Connecting to WebSocket:', wsUrl);

        try {
            this.websocket = new WebSocket(wsUrl);

            this.websocket.onopen = () => {
                console.log('✓ WebSocket connected');
                this.reconnectAttempts = 0;
                this.startHeartbeat();
            };

            this.websocket.onmessage = (event) => {
                const data = JSON.parse(event.data);
                this.handleCommand(data);
            };

            this.websocket.onerror = (error) => {
                console.log('WebSocket error, falling back to polling');
                this.useWebSocket = false;
                this.connectToServer();
            };

            this.websocket.onclose = () => {
                console.log('WebSocket closed');
                this.stopHeartbeat();
                if (this.useWebSocket && this.reconnectAttempts < this.maxReconnectAttempts) {
                    this.reconnectAttempts++;
                    console.log(`Reconnecting... (attempt ${this.reconnectAttempts})`);
                    setTimeout(() => this.connectWebSocket(), this.reconnectDelay);
                } else {
                    console.log('Switching to polling mode');
                    this.useWebSocket = false;
                    this.connectToServer();
                }
            };
        } catch (error) {
            console.log('WebSocket not supported, using polling');
            this.useWebSocket = false;
            this.connectToServer();
        }
    }

    /**
     * Heartbeat over WebSocket so the server's /api/health can tell a live
     * browser from a frozen one (a frozen tab keeps the TCP connection open)
     */
    startHeartbeat() {
        this.stopHeartbeat();
        this.heartbeatInterval = setInterval(() => {
            if (this.websocket && this.websocket.readyState === WebSocket.OPEN) {
                this.websocket.send(JSON.stringify({ action: 'ping' }));
            }
        }, 2000);
    }

    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }

    /**
     * Handle command from server (WebSocket or polling)
     */
    handleCommand(data) {
        if (data.action === 'setDisplay') {
            console.log('Received setDisplay command:', data);
            display.setDisplay(
                data.line1 || '', data.line2 || '', data.line3 || '',
                data.line4 || '', data.line5 || '', data.line6 || '',
                extractColors(data)
            );
        } else if (data.action === 'clear') {
            console.log('Received clear command');
            display.clear();
        } else if (data.action === 'demo') {
            console.log('Received demo command');
            display.startDemo();
        } else if (data.action === 'datetime') {
            console.log('Received datetime command:', data.enable);
            if (data.enable) {
                display.startDateTimeMode();
            } else {
                display.stopDateTimeMode();
            }
        } else if (data.action === 'setSound') {
            console.log('Received setSound command:', data.enabled);
            audioSystem.setEnabled(data.enabled);
        } else if (data.action === 'state') {
            console.log('Received state:', data.data);
            // Could sync state here if needed
        }
    }

    /**
     * Poll server for commands (fallback)
     */
    pollCommands() {
        if (!this.pollingActive) return;

        fetch('/api/commands')
            .then(response => response.json())
            .then(data => {
                this.pollErrorCount = 0;
                this.handleCommand(data);
            })
            .catch(error => {
                // Server unavailable — back off instead of hammering
                this.pollErrorCount++;
            })
            .finally(() => {
                // Exponential backoff on errors: 500ms → 1s → 2s → … max 30s
                const delay = this.pollErrorCount > 0
                    ? Math.min(this.pollingInterval * Math.pow(2, this.pollErrorCount - 1), 30000)
                    : this.pollingInterval;
                setTimeout(() => this.pollCommands(), delay);
            });
    }

    /**
     * Stop polling
     */
    stopPolling() {
        this.pollingActive = false;
        if (this.websocket) {
            this.websocket.close();
            this.websocket = null;
        }
    }

    /**
     * Setup PostMessage API for iframe communication
     */
    setupPostMessageAPI() {
        window.addEventListener('message', (event) => {
            const { action, data } = event.data;

            switch (action) {
                case 'setDisplay':
                    display.setDisplay(
                        data.line1, data.line2, data.line3,
                        data.line4, data.line5, data.line6,
                        extractColors(data)
                    );
                    break;
                case 'setLine':
                    display.setLine(data.lineIndex, data.text, data.color);
                    break;
                case 'setLineColor':
                    display.setLineColor(data.lineIndex, data.color);
                    break;
                case 'clear':
                    display.clear();
                    break;
                case 'demo':
                    display.startDemo();
                    break;
                case 'datetime':
                    if (data.enable) {
                        display.startDateTimeMode();
                    } else {
                        display.stopDateTimeMode();
                    }
                    break;
                case 'toggleSound':
                    const currentState = audioSystem.isEnabled();
                    audioSystem.setEnabled(!currentState);
                    break;
                case 'getState':
                    event.source.postMessage({
                        type: 'splitflapState',
                        display: display.getCurrentDisplay(),
                        isAnimating: display.getIsAnimating(),
                        datetimeMode: display.isDateTimeModeActive(),
                        soundEnabled: audioSystem.isEnabled()
                    }, event.origin);
                    break;
                case 'customCommand':
                    // Handle custom commands from admin UI
                    const { command, params } = event.data;
                    if (command && window.splitflapAPI[command]) {
                        window.splitflapAPI[command](...(params || []));
                    }
                    break;
                case 'setFlipSpeed':
                    // Update flip speed
                    if (event.data.speed) {
                        config.setTiming('flipDuration', event.data.speed);
                        console.log(`Flip speed updated to ${event.data.speed}ms`);
                    }
                    break;
            }
        });
    }

    /**
     * Setup JavaScript API
     */
    setupJavaScriptAPI() {
        window.splitflapAPI = {
            // Set text on a specific line (0-5), optionally with a color
            setLine: (lineIndex, text, color) => {
                display.setLine(lineIndex, text, color);
            },

            // Set all lines at once; optional 6 colors as further arguments
            setDisplay: (line1 = '', line2 = '', line3 = '', line4 = '', line5 = '', line6 = '', ...colors) => {
                display.setDisplay(line1, line2, line3, line4, line5, line6, colors.length ? colors : null);
            },

            // Change the color of a line (0-5) without changing its text
            setLineColor: (lineIndex, color) => {
                display.setLineColor(lineIndex, color);
            },

            // Available color names
            getColors: () => Object.keys(config.colors),

            // Current color per line (null = default white)
            getCurrentColors: () => display.getCurrentColors(),

            // Clear all lines
            clear: () => {
                display.clear();
            },

            // Start demo sequence
            demo: () => {
                display.startDemo();
            },

            // Enable/disable datetime mode
            datetime: (enable = true) => {
                if (enable) {
                    display.startDateTimeMode();
                } else {
                    display.stopDateTimeMode();
                }
            },

            // Toggle sound
            toggleSound: () => {
                const currentState = audioSystem.isEnabled();
                audioSystem.setEnabled(!currentState);
            },

            // Get current display state
            getCurrentDisplay: () => {
                return display.getCurrentDisplay();
            },

            // Check if animation is running
            isAnimating: () => {
                return display.getIsAnimating();
            },

            // Check if datetime mode is active
            isDateTimeMode: () => {
                return display.isDateTimeModeActive();
            },

            // Check if sound is enabled
            isSoundEnabled: () => {
                return audioSystem.isEnabled();
            },

            // Start scrolling text on a specific line
            startScrolling: (lineIndex, text, loop = true) => {
                display.modes.startScrolling(lineIndex, text, loop);
            },

            // Start marquee text across all lines
            startMarquee: (text, loop = true) => {
                display.modes.startMarquee(text, loop);
            },

            // Stop all animated modes
            stopAllModes: () => {
                display.modes.stopAllModes();
            }
        };
    }
}

// Export singleton instance
export const api = new API();