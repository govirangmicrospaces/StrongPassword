/**
 * Strong Password Generator Application
 * Implements stateless client-side password generation with IndexedDB storage
 */

class PasswordGenerator {
  constructor() {
    this.dbName = 'PasswordGeneratorDB';
    this.dbVersion = 1;
    this.db = null;
    this.init();
  }

  /**
   * Initialize the application
   */
  async init() {
    await this.initDB();
    this.initEventListeners();
    this.initTheme();
    this.loadStoredPasswords();
    
    // Initialize feather icons
    feather.replace();
  }

  /**
   * Initialize IndexedDB
   */
  async initDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);
      
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };
      
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        
        // Create passwords store
        if (!db.objectStoreNames.contains('passwords')) {
          const store = db.createObjectStore('passwords', { 
            keyPath: 'id', 
            autoIncrement: true 
          });
          store.createIndex('timestamp', 'timestamp', { unique: false });
          store.createIndex('strength', 'strength', { unique: false });
        }
      };
    });
  }

  /**
   * Initialize event listeners
   */
  initEventListeners() {
    // Generate button
    const generateBtn = document.getElementById('generateBtn');
    generateBtn.addEventListener('click', () => this.generatePassword());

    // Theme toggle
    const themeToggle = document.getElementById('themeToggle');
    themeToggle.addEventListener('click', () => this.toggleTheme());

    // Length slider
    const lengthSlider = document.getElementById('lengthSlider');
    const lengthOutput = lengthSlider.nextElementSibling;
    
    lengthSlider.addEventListener('input', (e) => {
      lengthOutput.textContent = e.target.value;
      this.provideFeedback(); // <100ms feedback
    });

    // Checkbox change events for instant feedback
    const checkboxes = document.querySelectorAll('input[type="checkbox"]');
    checkboxes.forEach(checkbox => {
      checkbox.addEventListener('change', () => this.provideFeedback());
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey) {
        switch(e.key) {
          case 'g':
            e.preventDefault();
            this.generatePassword();
            break;
          case 'd':
            e.preventDefault();
            this.toggleTheme();
            break;
        }
      }
    });
  }

  /**
   * Provide instant feedback for user interactions (<100ms)
   */
  provideFeedback() {
    const startTime = performance.now();
    
    // Visual feedback for form validation
    const hasValidOptions = this.validateOptions();
    const generateBtn = document.getElementById('generateBtn');
    
    if (hasValidOptions) {
      generateBtn.style.opacity = '1';
      generateBtn.disabled = false;
    } else {
      generateBtn.style.opacity = '0.6';
      generateBtn.disabled = true;
    }
    
    // Log performance
    const endTime = performance.now();
    if (endTime - startTime > 100) {
      console.warn(`Feedback took ${endTime - startTime}ms - exceeds 100ms budget`);
    }
  }

  /**
   * Validate user options
   */
  validateOptions() {
    const uppercase = document.getElementById('uppercase').checked;
    const lowercase = document.getElementById('lowercase').checked;
    const numbers = document.getElementById('numbers').checked;
    const symbols = document.getElementById('symbols').checked;
    
    return uppercase || lowercase || numbers || symbols;
  }

  /**
   * Generate password with loading states
   */
  async generatePassword() {
    const startTime = performance.now();
    
    if (!this.validateOptions()) {
      this.showToast('Please select at least one character type', 'error');
      return;
    }

    // Show loading for operations >1s
    const loadingOverlay = document.getElementById('loadingOverlay');
    const loadingTimeout = setTimeout(() => {
      loadingOverlay.classList.add('show');
    }, 1000);

    try {
      const options = this.getPasswordOptions();
      const password = await this.generateSecurePassword(options);
      const strength = this.calculateStrength(password, options);
      
      const passwordData = {
        password,
        strength,
        options,
        timestamp: new Date().toISOString(),
        id: Date.now() // Simple ID generation
      };

      // Save to IndexedDB
      await this.savePassword(passwordData);
      
      // Add to UI
      this.addPasswordCard(passwordData);
      
      // Show success toast
      this.showToast('Password generated successfully!', 'success');
      
    } catch (error) {
      console.error('Password generation failed:', error);
      this.showToast('Failed to generate password. Please try again.', 'error');
    } finally {
      clearTimeout(loadingTimeout);
      loadingOverlay.classList.remove('show');
      
      // Log performance
      const endTime = performance.now();
      console.log(`Password generation took ${endTime - startTime}ms`);
    }
  }

  /**
   * Get password generation options from UI
   */
  getPasswordOptions() {
    return {
      length: parseInt(document.getElementById('lengthSlider').value),
      uppercase: document.getElementById('uppercase').checked,
      lowercase: document.getElementById('lowercase').checked,
      numbers: document.getElementById('numbers').checked,
      symbols: document.getElementById('symbols').checked,
      excludeSimilar: document.getElementById('excludeSimilar').checked,
      excludeAmbiguous: document.getElementById('excludeAmbiguous').checked
    };
  }

  /**
   * Generate secure password based on options
   */
  async generateSecurePassword(options) {
    let charset = '';
    
    if (options.uppercase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (options.lowercase) charset += 'abcdefghijklmnopqrstuvwxyz';
    if (options.numbers) charset += '0123456789';
    if (options.symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';
    
    // Remove similar characters if requested
    if (options.excludeSimilar) {
      charset = charset.replace(/[0Ol1]/g, '');
    }
    
    // Remove ambiguous characters if requested
    if (options.excludeAmbiguous) {
      charset = charset.replace(/[{}[\]()\/\\~,;.<>]/g, '');
    }
    
    if (!charset) {
      throw new Error('No valid characters available for password generation');
    }
    
    // Use crypto.getRandomValues for secure random generation
    const password = [];
    const array = new Uint32Array(options.length);
    crypto.getRandomValues(array);
    
    for (let i = 0; i < options.length; i++) {
      password.push(charset[array[i] % charset.length]);
    }
    
    return password.join('');
  }

  /**
   * Calculate password strength
   */
  calculateStrength(password, options) {
    let score = 0;
    
    // Length bonus
    score += Math.min(password.length * 2, 50);
    
    // Character variety bonus
    if (options.uppercase) score += 10;
    if (options.lowercase) score += 10;
    if (options.numbers) score += 10;
    if (options.symbols) score += 15;
    
    // Length penalties/bonuses
    if (password.length < 12) score -= 10;
    if (password.length >= 16) score += 10;
    if (password.length >= 24) score += 15;
    
    // Return strength category
    if (score < 40) return 'weak';
    if (score < 70) return 'medium';
    return 'strong';
  }

  /**
   * Save password to IndexedDB
   */
  async savePassword(passwordData) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(['passwords'], 'readwrite');
      const store = transaction.objectStore('passwords');
      const request = store.add(passwordData);
      
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Load stored passwords from IndexedDB
   */
  async loadStoredPasswords() {
    try {
      const passwords = await this.getAllPasswords();
      // Show only the last 6 passwords
      const recentPasswords = passwords.slice(-6).reverse();
      
      recentPasswords.forEach(password => {
        this.addPasswordCard(password);
      });
    } catch (error) {
      console.error('Failed to load stored passwords:', error);
    }
  }

  /**
   * Get all passwords from IndexedDB
   */
  async getAllPasswords() {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction(['passwords'], 'readonly');
      const store = transaction.objectStore('passwords');
      const request = store.getAll();
      
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Add password card to UI
   */
  addPasswordCard(passwordData) {
    const cardGrid = document.getElementById('cardGrid');
    
    const card = document.createElement('div');
    card.className = 'password-card';
    card.setAttribute('role', 'article');
    card.setAttribute('aria-label', `Generated password from ${new Date(passwordData.timestamp).toLocaleString()}`);
    
    const strengthClass = `strength-${passwordData.strength}`;
    const strengthText = passwordData.strength.charAt(0).toUpperCase() + passwordData.strength.slice(1);
    
    card.innerHTML = `
      <div class="password-card__header">
        <h3 class="password-card__title">Password #${passwordData.id}</h3>
        <span class="password-card__strength ${strengthClass}">${strengthText}</span>
      </div>
      <div class="password-card__password" aria-label="Generated password">${passwordData.password}</div>
      <div class="password-card__actions">
        <button class="card-action-btn card-action-btn--primary" onclick="passwordGen.copyPassword('${passwordData.password}')" aria-label="Copy password">
          <i data-feather="copy"></i>
          Copy
        </button>
        <button class="card-action-btn" onclick="passwordGen.sharePassword('${passwordData.password}')" aria-label="Share password">
          <i data-feather="share-2"></i>
          Share
        </button>
        <button class="card-action-btn" onclick="passwordGen.deletePassword(${passwordData.id}, this)" aria-label="Delete password">
          <i data-feather="trash-2"></i>
          Delete
        </button>
      </div>
    `;
    
    // Add to beginning of grid
    cardGrid.insertBefore(card, cardGrid.firstChild);
    
    // Limit to 6 cards
    while (cardGrid.children.length > 6) {
      cardGrid.removeChild(cardGrid.lastChild);
    }
    
    // Replace feather icons in the new card
    feather.replace();
  }

  /**
   * Copy password to clipboard
   */
  async copyPassword(password) {
    try {
      await navigator.clipboard.writeText(password);
      this.showToast('Password copied to clipboard!', 'success');
    } catch (error) {
      console.error('Failed to copy password:', error);
      this.showToast('Failed to copy password', 'error');
    }
  }

  /**
   * Share password (if Web Share API is available)
   */
  async sharePassword(password) {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Generated Password',
          text: password
        });
      } catch (error) {
        if (error.name !== 'AbortError') {
          console.error('Failed to share password:', error);
          this.showToast('Failed to share password', 'error');
        }
      }
    } else {
      // Fallback to copy
      this.copyPassword(password);
    }
  }

  /**
   * Delete password from IndexedDB and UI
   */
  async deletePassword(id, buttonElement) {
    try {
      // Delete from IndexedDB
      const transaction = this.db.transaction(['passwords'], 'readwrite');
      const store = transaction.objectStore('passwords');
      await store.delete(id);
      
      // Remove from UI
      const card = buttonElement.closest('.password-card');
      card.style.transform = 'translateX(-100%)';
      card.style.opacity = '0';
      
      setTimeout(() => {
        card.remove();
      }, 300);
      
      this.showToast('Password deleted', 'success');
    } catch (error) {
      console.error('Failed to delete password:', error);
      this.showToast('Failed to delete password', 'error');
    }
  }

  /**
   * Initialize theme
   */
  initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'light';
    this.setTheme(savedTheme);
  }

  /**
   * Toggle theme
   */
  toggleTheme() {
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
    const newTheme = currentTheme === 'light' ? 'dark' : 'light';
    this.setTheme(newTheme);
  }

  /**
   * Set theme
   */
  setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    
    // Update theme toggle icon
    const themeIcon = document.querySelector('.theme-toggle__icon');
    themeIcon.setAttribute('data-feather', theme === 'light' ? 'moon' : 'sun');
    feather.replace();
  }

  /**
   * Show toast notification
   */
  showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type}`;
    toast.classList.add('show');
    
    setTimeout(() => {
      toast.classList.remove('show');
    }, 3000);
  }
}

// Initialize the application
let passwordGen;
document.addEventListener('DOMContentLoaded', () => {
  passwordGen = new PasswordGenerator();
});

// Service Worker registration for PWA capabilities
// Service Worker registration for PWA capabilities - CORRECTED
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Use the correct filename
    navigator.serviceWorker.register('/service-worker.js')
      .then((registration) => {
        console.log('SW registered successfully: ', registration.scope);
        
        // Listen for updates
        registration.addEventListener('updatefound', () => {
          console.log('SW update found');
          const newWorker = registration.installing;
          
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              console.log('New SW installed, showing update notification');
              // Show update available notification
              if (window.passwordGen) {
                window.passwordGen.showToast('App update available! Refresh to get the latest version.', 'success');
              }
            }
          });
        });
      })
      .catch((registrationError) => {
        console.log('SW registration failed: ', registrationError);
        // Don't show error to user unless in development
        if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
          console.warn('Service Worker registration failed in development. This is normal if the file doesn\'t exist yet.');
        }
      });
  });
} else {
  console.log('Service Workers not supported in this browser');
}
