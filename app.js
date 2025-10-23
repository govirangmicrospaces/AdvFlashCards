// app.js - Production-ready flashcard application with spaced repetition

/**
 * FlashCard Master - Spaced Repetition Learning App
 * Features: Bulk import, SRS algorithm, multiple study modes, multimedia support
 */

// ==================== State Management ====================
const AppState = {
    currentScreen: 'home-screen',
    currentDeckId: null,
    currentCardId: null,
    studyMode: null,
    studySession: {
        cards: [],
        currentIndex: 0,
        results: [],
        isFlipped: false
    },
    theme: 'light',
    csvParsedCards: null
};

// ==================== Sample Data for Downloads ====================
const SAMPLE_DATA = {
    biology: `Q: What is photosynthesis? A: The process by which plants convert light energy into chemical energy stored in glucose

Q: Define osmosis A: The movement of water molecules across a semipermeable membrane from an area of lower solute concentration to higher concentration

Q: What are mitochondria? A: The powerhouse of the cell - organelles responsible for producing ATP through cellular respiration

Q: What is DNA? A: Deoxyribonucleic acid - the molecule that carries genetic instructions for all living organisms

Q: Define natural selection A: The process where organisms better adapted to their environment survive and reproduce more successfully

Q: What is the cell membrane? A: A selectively permeable barrier that surrounds the cell and controls what enters and exits

Q: Define photosynthesis equation A: $6CO_2 + 6H_2O + light \\rightarrow C_6H_{12}O_6 + 6O_2$`,

    spanish: `Question - Hello | Answer - Hola

Question - Goodbye | Answer - Adiós

Question - Thank you | Answer - Gracias

Question - Please | Answer - Por favor

Question - How are you? | Answer - ¿Cómo estás?

Question - What is your name? | Answer - ¿Cómo te llamas?

Question - Good morning | Answer - Buenos días

Question - Good night | Answer - Buenas noches

Question - Yes | Answer - Sí

Question - No | Answer - No`,

    math: `Pythagorean Theorem ### $a^2 + b^2 = c^2$ where c is the hypotenuse @@@ Quadratic Formula ### $x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$ @@@ Area of Circle ### $A = \\pi r^2$ where r is the radius @@@ Slope Formula ### $m = \\frac{y_2 - y_1}{x_2 - x_1}$ @@@ Distance Formula ### $d = \\sqrt{(x_2-x_1)^2 + (y_2-y_1)^2}$ @@@ Area of Triangle ### $A = \\frac{1}{2}bh$ where b is base and h is height`,

    csv: `Question,Answer,Image URL
When did World War II end?,1945,
Who was the first President of the United States?,George Washington,
What year did the Berlin Wall fall?,1989,
When was the Declaration of Independence signed?,July 4 1776,
Who discovered America in 1492?,Christopher Columbus,
What year did the French Revolution begin?,1789,
When did the Cold War end?,1991,
Who was the first person on the moon?,Neil Armstrong in 1969,
What is the capital of France?,Paris,
Define democracy,A system of government where citizens have power to decide through voting`
};

// ==================== IndexedDB Setup ====================
const DB_NAME = 'FlashCardMasterDB';
const DB_VERSION = 1;
let db = null;

function initDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            db = request.result;
            resolve(db);
        };

        request.onupgradeneeded = (event) => {
            const database = event.target.result;

            // Decks store
            if (!database.objectStoreNames.contains('decks')) {
                const deckStore = database.createObjectStore('decks', { keyPath: 'id', autoIncrement: true });
                deckStore.createIndex('name', 'name', { unique: false });
            }

            // Cards store
            if (!database.objectStoreNames.contains('cards')) {
                const cardStore = database.createObjectStore('cards', { keyPath: 'id', autoIncrement: true });
                cardStore.createIndex('deckId', 'deckId', { unique: false });
                cardStore.createIndex('nextReview', 'nextReview', { unique: false });
            }
        };
    });
}

// ==================== Security: Input Sanitization ====================
function sanitizeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function sanitizeInput(input) {
    if (typeof input !== 'string') return input;
    return input.replace(/[<>&'"]/g, (char) => {
        const entities = {
            '<': '&lt;',
            '>': '&gt;',
            '&': '&amp;',
            "'": '&apos;',
            '"': '&quot;'
        };
        return entities[char] || char;
    });
}

// ==================== Database Operations ====================
async function saveDeck(deck) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['decks'], 'readwrite');
        const store = transaction.objectStore('decks');
        const request = deck.id ? store.put(deck) : store.add(deck);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function getAllDecks() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['decks'], 'readonly');
        const store = transaction.objectStore('decks');
        const request = store.getAll();

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function getDeck(id) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['decks'], 'readonly');
        const store = transaction.objectStore('decks');
        const request = store.get(id);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function deleteDeck(id) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['decks'], 'readwrite');
        const store = transaction.objectStore('decks');
        const request = store.delete(id);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

async function saveCard(card) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['cards'], 'readwrite');
        const store = transaction.objectStore('cards');
        const request = card.id ? store.put(card) : store.add(card);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function getCardsByDeck(deckId) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['cards'], 'readonly');
        const store = transaction.objectStore('cards');
        const index = store.index('deckId');
        const request = index.getAll(deckId);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function deleteCard(id) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['cards'], 'readwrite');
        const store = transaction.objectStore('cards');
        const request = store.delete(id);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

async function deleteCardsByDeck(deckId) {
    const cards = await getCardsByDeck(deckId);
    const promises = cards.map(card => deleteCard(card.id));
    return Promise.all(promises);
}

// ==================== Spaced Repetition Algorithm ====================
function createCard(deckId, question, answer, imageUrl = null) {
    return {
        deckId,
        question: sanitizeInput(question),
        answer: sanitizeInput(answer),
        imageUrl: imageUrl ? sanitizeInput(imageUrl) : null,
        bucket: 0,
        easeFactor: 2.5,
        interval: 0,
        nextReview: Date.now(),
        reviewCount: 0,
        correctStreak: 0,
        createdAt: Date.now(),
        updatedAt: Date.now()
    };
}

function updateCardSRS(card, rating) {
    const now = Date.now();
    const updatedCard = { ...card };

    updatedCard.reviewCount++;
    updatedCard.updatedAt = now;

    if (rating === 1) {
        updatedCard.bucket = Math.max(0, updatedCard.bucket - 1);
        updatedCard.interval = 1;
        updatedCard.correctStreak = 0;
        updatedCard.easeFactor = Math.max(1.3, updatedCard.easeFactor - 0.2);
    } else if (rating === 2) {
        if (updatedCard.bucket < 4) {
            updatedCard.bucket++;
        }
        updatedCard.correctStreak++;
        updatedCard.interval = calculateInterval(updatedCard);
    } else if (rating === 3) {
        updatedCard.bucket = Math.min(4, updatedCard.bucket + 2);
        updatedCard.correctStreak++;
        updatedCard.easeFactor = Math.min(2.5, updatedCard.easeFactor + 0.1);
        updatedCard.interval = calculateInterval(updatedCard) * 1.3;
    }

    updatedCard.nextReview = now + (updatedCard.interval * 24 * 60 * 60 * 1000);
    return updatedCard;
}

function calculateInterval(card) {
    const baseIntervals = [0, 1, 3, 7, 14];
    const baseInterval = baseIntervals[card.bucket] || 30;
    return baseInterval * card.easeFactor;
}

function getDueCards(cards) {
    const now = Date.now();
    return cards.filter(card => card.nextReview <= now);
}

function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// ==================== Bulk Import Parser ====================
function parseBulkImport(text) {
    const cards = [];
    const sanitizedText = text.trim();

    const qaPattern = /Q:\s*(.+?)\s*A:\s*(.+?)(?=Q:|$)/gis;
    let matches = [...sanitizedText.matchAll(qaPattern)];

    if (matches.length > 0) {
        matches.forEach(match => {
            if (match[1] && match[2]) {
                cards.push({ question: match[1].trim(), answer: match[2].trim() });
            }
        });
        return cards;
    }

    const questionAnswerPattern = /Question\s*-\s*(.+?)\s*\|\s*Answer\s*-\s*(.+?)(?=Question|$)/gis;
    matches = [...sanitizedText.matchAll(questionAnswerPattern)];

    if (matches.length > 0) {
        matches.forEach(match => {
            if (match[1] && match[2]) {
                cards.push({ question: match[1].trim(), answer: match[2].trim() });
            }
        });
        return cards;
    }

    const parts = sanitizedText.split('@@@').filter(p => p.trim());
    
    if (parts.length > 0) {
        parts.forEach(part => {
            if (part.includes('###')) {
                const [question, answer] = part.split('###').map(s => s.trim());
                if (question && answer) {
                    cards.push({ question, answer });
                }
            }
        });
        
        if (cards.length > 0) return cards;
    }

    const lines = sanitizedText.split('\n').filter(line => line.trim());
    if (lines.length >= 2 && lines.length % 2 === 0) {
        for (let i = 0; i < lines.length; i += 2) {
            cards.push({ question: lines[i].trim(), answer: lines[i + 1].trim() });
        }
    }

    return cards;
}

// ==================== CSV Parser ====================
function parseCSV(csvText) {
    const lines = csvText.split('\n').filter(line => line.trim());
    const cards = [];
    
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        const parts = [];
        let current = '';
        let inQuotes = false;
        
        for (let j = 0; j < line.length; j++) {
            const char = line[j];
            
            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                parts.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        parts.push(current.trim());
        
        if (parts.length >= 2) {
            cards.push({
                question: parts[0].replace(/^"|"$/g, '').trim(),
                answer: parts[1].replace(/^"|"$/g, '').trim(),
                imageUrl: parts[2] ? parts[2].replace(/^"|"$/g, '').trim() : null
            });
        }
    }
    
    return cards;
}

// ==================== Sample File Download ====================
function downloadSampleFile(type) {
    const content = SAMPLE_DATA[type];
    if (!content) return;

    const fileExtension = type === 'csv' ? 'csv' : 'txt';
    const mimeType = type === 'csv' ? 'text/csv' : 'text/plain';
    const filename = `flashcard_sample_${type}.${fileExtension}`;

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    showToast(`Downloaded ${filename}!`, 'success');
}

// ==================== Markdown & LaTeX Rendering ====================
function renderMarkdown(text) {
    let html = text;
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    html = html.replace(/\n/g, '<br>');
    return html;
}

function renderLaTeX(element) {
    if (typeof renderMathInElement !== 'undefined') {
        try {
            renderMathInElement(element, {
                delimiters: [
                    { left: '$$', right: '$$', display: true },
                    { left: '$', right: '$', display: false }
                ],
                throwOnError: false
            });
        } catch (error) {
            console.error('LaTeX rendering error:', error);
        }
    }
}

// ==================== UI Utilities ====================
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function switchScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });

    const targetScreen = document.getElementById(screenId);
    if (targetScreen) {
        targetScreen.classList.add('active');
        AppState.currentScreen = screenId;
    }
}

function toggleTheme() {
    AppState.theme = AppState.theme === 'light' ? 'dark' : 'light';
    document.body.classList.toggle('dark');
    
    const themeBtn = document.querySelector('[data-action="theme"]');
    themeBtn.textContent = AppState.theme === 'dark' ? '☀️' : '🌙';
    
    localStorage.setItem('flashcard-theme', AppState.theme);
}

// ==================== Screen Rendering Functions ====================
async function renderHomeScreen() {
    const decks = await getAllDecks();
    const allCards = await Promise.all(decks.map(deck => getCardsByDeck(deck.id)));

    const totalDecks = decks.length;
    const totalCards = allCards.flat().length;
    const dueToday = allCards.flat().filter(card => card.nextReview <= Date.now()).length;

    document.getElementById('total-decks').textContent = totalDecks;
    document.getElementById('total-cards').textContent = totalCards;
    document.getElementById('due-today').textContent = dueToday;
}

async function renderDecksScreen() {
    const decks = await getAllDecks();
    const decksList = document.getElementById('decks-list');

    if (decks.length === 0) {
        decksList.innerHTML = '<p style="text-align:center;color:var(--text-secondary);">No decks yet. Create your first deck to get started!</p>';
        return;
    }

    const deckCards = await Promise.all(
        decks.map(async deck => {
            const cards = await getCardsByDeck(deck.id);
            return { deck, cards };
        })
    );

    decksList.innerHTML = deckCards.map(({ deck, cards }) => {
        const dueCards = getDueCards(cards);
        return `
            <div class="deck-card" data-deck-id="${deck.id}">
                <h3>${sanitizeHTML(deck.name)}</h3>
                <p>${sanitizeHTML(deck.description || 'No description')}</p>
                <div class="deck-meta">
                    <span>📚 ${cards.length} cards</span>
                    <span>⏰ ${dueCards.length} due</span>
                </div>
            </div>
        `;
    }).join('');

    document.querySelectorAll('.deck-card').forEach(card => {
        card.addEventListener('click', (e) => {
            const deckId = parseInt(card.dataset.deckId);
            showDeckDetail(deckId);
        });
    });
}

async function showDeckDetail(deckId) {
    AppState.currentDeckId = deckId;
    const deck = await getDeck(deckId);
    const cards = await getCardsByDeck(deckId);

    document.getElementById('deck-detail-title').textContent = deck.name;
    document.getElementById('deck-total-cards').textContent = cards.length;

    const dueCards = getDueCards(cards);
    document.getElementById('deck-due-cards').textContent = dueCards.length;

    const mastered = cards.filter(card => card.bucket >= 4).length;
    document.getElementById('deck-mastered').textContent = mastered;

    const cardsList = document.getElementById('cards-list');
    if (cards.length === 0) {
        cardsList.innerHTML = '<p style="text-align:center;color:var(--text-secondary);">No cards in this deck. Add your first card!</p>';
    } else {
        cardsList.innerHTML = cards.map(card => `
            <div class="card-item" data-card-id="${card.id}">
                <div class="card-content-preview">
                    <div class="card-question-preview">${sanitizeHTML(card.question.substring(0, 80))}${card.question.length > 80 ? '...' : ''}</div>
                    <div class="card-answer-preview">${sanitizeHTML(card.answer.substring(0, 60))}${card.answer.length > 60 ? '...' : ''}</div>
                </div>
                <div class="card-item-actions">
                    <button class="btn-small" data-action="edit-card" data-card-id="${card.id}">Edit</button>
                    <button class="btn-small" data-action="delete-card" data-card-id="${card.id}">Delete</button>
                </div>
            </div>
        `).join('');
    }

    switchScreen('deck-detail-screen');
}

function startStudySession(deckId, mode) {
    AppState.studyMode = mode;
    
    getCardsByDeck(deckId).then(cards => {
        const dueCards = getDueCards(cards);
        const studyCards = dueCards.length > 0 ? dueCards : cards;

        if (studyCards.length === 0) {
            showToast('No cards to study!', 'info');
            return;
        }

        AppState.studySession = {
            cards: shuffleArray(studyCards),
            currentIndex: 0,
            results: [],
            isFlipped: false
        };

        document.getElementById('mode-selector').style.display = 'none';
        document.getElementById('study-container').style.display = 'block';
        
        renderStudyCard();
    });
}

function renderStudyCard() {
    const { cards, currentIndex } = AppState.studySession;
    const card = cards[currentIndex];

    if (!card) {
        showStudyComplete();
        return;
    }

    document.getElementById('study-counter').textContent = `${currentIndex + 1}/${cards.length}`;
    const progressPercent = ((currentIndex + 1) / cards.length) * 100;
    document.getElementById('progress-fill').style.width = `${progressPercent}%`;

    const flashcard = document.getElementById('flashcard');
    const cardFront = document.querySelector('#card-front .card-content');
    const cardBack = document.querySelector('#card-back .card-content');
    const controls = document.getElementById('study-controls');

    flashcard.classList.remove('flipped');
    AppState.studySession.isFlipped = false;

    cardFront.innerHTML = renderMarkdown(card.question);
    if (card.imageUrl) {
        cardFront.innerHTML += `<img src="${sanitizeHTML(card.imageUrl)}" alt="Card image">`;
    }
    renderLaTeX(cardFront);

    cardBack.innerHTML = renderMarkdown(card.answer);
    renderLaTeX(cardBack);

    if (AppState.studyMode === 'classic') {
        renderClassicControls(controls);
    } else if (AppState.studyMode === 'mcq') {
        renderMCQControls(controls, card);
    } else if (AppState.studyMode === 'type') {
        renderTypeControls(controls, card);
    } else if (AppState.studyMode === 'shuffle') {
        const modes = ['classic', 'mcq', 'type'];
        const randomMode = modes[Math.floor(Math.random() * modes.length)];
        AppState.studyMode = randomMode;
        renderStudyCard();
        return;
    }
}

function renderClassicControls(controls) {
    const { isFlipped } = AppState.studySession;

    if (!isFlipped) {
        controls.innerHTML = `
            <button class="btn-primary" data-action="flip-card">Show Answer 🔄</button>
        `;
    } else {
        controls.innerHTML = `
            <button class="btn-danger" data-action="rate-card" data-rating="1">Hard 😓</button>
            <button class="btn-secondary" data-action="rate-card" data-rating="2">Good 👍</button>
            <button class="btn-primary" data-action="rate-card" data-rating="3">Easy 😎</button>
        `;
    }
}

function renderMCQControls(controls, card) {
    getCardsByDeck(card.deckId).then(allCards => {
        const otherCards = allCards.filter(c => c.id !== card.id);
        const distractors = shuffleArray(otherCards).slice(0, 3);
        const options = shuffleArray([...distractors, card]);

        controls.innerHTML = `
            <div class="mcq-options">
                ${options.map((opt, idx) => `
                    <button class="mcq-option" data-card-id="${opt.id}" data-is-correct="${opt.id === card.id}">
                        ${String.fromCharCode(65 + idx)}. ${sanitizeHTML(opt.answer.substring(0, 100))}
                    </button>
                `).join('')}
            </div>
        `;
    });
}

function renderTypeControls(controls, card) {
    controls.innerHTML = `
        <input type="text" class="type-answer-input" placeholder="Type your answer..." data-answer="${sanitizeHTML(card.answer)}">
        <button class="btn-primary" data-action="check-typed-answer">Check Answer ✓</button>
    `;
}

// ==================== Event Handlers ====================
function handleFlipCard() {
    const flashcard = document.getElementById('flashcard');
    flashcard.classList.toggle('flipped');
    AppState.studySession.isFlipped = !AppState.studySession.isFlipped;

    const controls = document.getElementById('study-controls');
    renderClassicControls(controls);
}

async function handleRateCard(rating) {
    const { cards, currentIndex } = AppState.studySession;
    const card = cards[currentIndex];

    const updatedCard = updateCardSRS(card, rating);
    await saveCard(updatedCard);

    AppState.studySession.results.push({ cardId: card.id, rating });
    AppState.studySession.currentIndex++;

    renderStudyCard();
}

function handleMCQSelection(e) {
    const button = e.target.closest('.mcq-option');
    if (!button || button.disabled) return;

    const isCorrect = button.dataset.isCorrect === 'true';
    const options = document.querySelectorAll('.mcq-option');

    options.forEach(opt => {
        opt.disabled = true;
        if (opt.dataset.isCorrect === 'true') {
            opt.classList.add('correct');
        }
    });

    if (isCorrect) {
        button.classList.add('correct');
        setTimeout(() => handleRateCard(3), 1000);
    } else {
        button.classList.add('incorrect');
        setTimeout(() => handleRateCard(1), 1000);
    }
}

function handleTypedAnswer() {
    const input = document.querySelector('.type-answer-input');
    const userAnswer = input.value.trim().toLowerCase();
    const correctAnswer = input.dataset.answer.toLowerCase();

    const similarity = calculateSimilarity(userAnswer, correctAnswer);

    if (similarity > 0.7) {
        showToast('Correct! 🎉', 'success');
        handleRateCard(3);
    } else if (similarity > 0.4) {
        showToast('Partially correct. Review the answer.', 'info');
        handleFlipCard();
    } else {
        showToast('Incorrect. Check the answer.', 'error');
        handleFlipCard();
    }
}

function calculateSimilarity(str1, str2) {
    const words1 = str1.split(/\s+/);
    const words2 = str2.split(/\s+/);
    const matches = words1.filter(word => words2.includes(word)).length;
    return matches / Math.max(words1.length, words2.length);
}

function showStudyComplete() {
    document.getElementById('study-container').style.display = 'none';
    document.getElementById('study-complete').style.display = 'block';

    const { results } = AppState.studySession;
    const total = results.length;
    const correct = results.filter(r => r.rating >= 2).length;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

    document.getElementById('session-total').textContent = total;
    document.getElementById('session-correct').textContent = correct;
    document.getElementById('session-accuracy').textContent = `${accuracy}%`;
}

function exportDeckToCSV(deckId) {
    getDeck(deckId).then(deck => {
        getCardsByDeck(deckId).then(cards => {
            const csvContent = [
                ['Question', 'Answer', 'Image URL', 'Bucket', 'Next Review'],
                ...cards.map(card => [
                    card.question,
                    card.answer,
                    card.imageUrl || '',
                    card.bucket,
                    new Date(card.nextReview).toLocaleDateString()
                ])
            ].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${deck.name.replace(/\s+/g, '_')}_flashcards.csv`;
            a.click();
            URL.revokeObjectURL(url);

            showToast('Deck exported successfully!', 'success');
        });
    });
}

// ==================== Event Delegation ====================
document.addEventListener('click', async (e) => {
    const target = e.target;
    const action = target.dataset.action || target.closest('[data-action]')?.dataset?.action;

    // Handle sample downloads
    if (target.classList.contains('sample-btn') || target.closest('.sample-btn')) {
        const btn = target.classList.contains('sample-btn') ? target : target.closest('.sample-btn');
        const sampleType = btn.dataset.sample;
        downloadSampleFile(sampleType);
        return;
    }

    // Handle MCQ selection
    if (target.classList.contains('mcq-option') || target.closest('.mcq-option')) {
        handleMCQSelection(e);
        return;
    }

    // Handle mode card selection - FIXED
    if (target.classList.contains('mode-card') || target.closest('.mode-card')) {
        const modeCard = target.classList.contains('mode-card') ? target : target.closest('.mode-card');
        const mode = modeCard.dataset.mode;
        if (mode && AppState.currentDeckId) {
            startStudySession(AppState.currentDeckId, mode);
        }
        return;
    }

    if (!action) return;

    try {
        // Navigation
        if (action === 'back-home') {
            switchScreen('home-screen');
            renderHomeScreen();
        } else if (action === 'back-decks') {
            switchScreen('decks-screen');
            renderDecksScreen();
        } else if (action === 'create-deck') {
            switchScreen('create-deck-screen');
        } else if (action === 'import-bulk') {
            switchScreen('import-screen');
        } else if (action === 'view-decks') {
            switchScreen('decks-screen');
            renderDecksScreen();
        }

        // Theme & Guide
        else if (action === 'theme') {
            toggleTheme();
        } else if (action === 'guide') {
            document.getElementById('guide-modal').showModal();
        } else if (action === 'close-guide') {
            document.getElementById('guide-modal').close();
        }

        // Deck actions
        else if (action === 'study-deck') {
            switchScreen('study-screen');
            document.getElementById('mode-selector').style.display = 'block';
            document.getElementById('study-container').style.display = 'none';
            document.getElementById('study-complete').style.display = 'none';
        } else if (action === 'add-card') {
            AppState.currentCardId = null;
            document.getElementById('modal-title').textContent = 'Add Card';
            document.getElementById('card-form').reset();
            document.getElementById('card-modal').showModal();
        } else if (action === 'export-deck') {
            exportDeckToCSV(AppState.currentDeckId);
        } else if (action === 'delete-deck') {
            if (confirm('Are you sure you want to delete this deck and all its cards?')) {
                await deleteCardsByDeck(AppState.currentDeckId);
                await deleteDeck(AppState.currentDeckId);
                showToast('Deck deleted successfully', 'success');
                switchScreen('decks-screen');
                renderDecksScreen();
            }
        }

        // Card actions
        else if (action === 'edit-card') {
            const cardId = parseInt(target.dataset.cardId);
            const cards = await getCardsByDeck(AppState.currentDeckId);
            const card = cards.find(c => c.id === cardId);
            if (card) {
                AppState.currentCardId = cardId;
                document.getElementById('modal-title').textContent = 'Edit Card';
                document.getElementById('card-question').value = card.question;
                document.getElementById('card-answer').value = card.answer;
                document.getElementById('card-image').value = card.imageUrl || '';
                document.getElementById('card-modal').showModal();
            }
        } else if (action === 'delete-card') {
            const cardId = parseInt(target.dataset.cardId);
            if (confirm('Delete this card?')) {
                await deleteCard(cardId);
                showToast('Card deleted', 'success');
                showDeckDetail(AppState.currentDeckId);
            }
        } else if (action === 'close-modal') {
            document.getElementById('card-modal').close();
        }

        // Study actions
        else if (action === 'flip-card') {
            handleFlipCard();
        } else if (action === 'rate-card') {
            const rating = parseInt(target.dataset.rating);
            handleRateCard(rating);
        } else if (action === 'check-typed-answer') {
            handleTypedAnswer();
        } else if (action === 'exit-study') {
            switchScreen('deck-detail-screen');
            showDeckDetail(AppState.currentDeckId);
        } else if (action === 'finish-study') {
            switchScreen('deck-detail-screen');
            showDeckDetail(AppState.currentDeckId);
        }

    } catch (error) {
        console.error('Action error:', error);
        showToast('An error occurred. Please try again.', 'error');
    }
});

// ==================== Form Submissions ====================
document.getElementById('deck-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const name = document.getElementById('deck-name').value.trim();
    const description = document.getElementById('deck-description').value.trim();

    if (!name) {
        showToast('Deck name is required', 'error');
        return;
    }

    const deck = {
        name: sanitizeInput(name),
        description: sanitizeInput(description),
        createdAt: Date.now(),
        updatedAt: Date.now()
    };

    try {
        const deckId = await saveDeck(deck);
        showToast('Deck created successfully!', 'success');
        AppState.currentDeckId = deckId;
        showDeckDetail(deckId);
    } catch (error) {
        console.error('Error creating deck:', error);
        showToast('Failed to create deck', 'error');
    }
});

document.getElementById('csv-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    document.getElementById('csv-filename').textContent = file.name;

    const reader = new FileReader();
    reader.onload = (event) => {
        const csvText = event.target.result;
        const cards = parseCSV(csvText);
        
        const deckName = file.name.replace(/\.(csv|txt)$/i, '').replace(/_/g, ' ');
        document.getElementById('import-deck-name').value = deckName;
        
        document.getElementById('import-preview').textContent = `${cards.length} cards detected from file`;
        
        AppState.csvParsedCards = cards;
    };
    reader.readAsText(file);
});

document.getElementById('import-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const deckName = document.getElementById('import-deck-name').value.trim();
    let parsedCards;

    if (AppState.csvParsedCards && AppState.csvParsedCards.length > 0) {
        parsedCards = AppState.csvParsedCards;
    } else {
        const importText = document.getElementById('import-text').value.trim();
        if (!importText) {
            showToast('Please provide content or upload a file', 'error');
            return;
        }
        parsedCards = parseBulkImport(importText);
    }

    if (!deckName) {
        showToast('Please provide deck name', 'error');
        return;
    }

    if (parsedCards.length === 0) {
        showToast('Could not parse any cards. Check format.', 'error');
        return;
    }

    try {
        const deck = {
            name: sanitizeInput(deckName),
            description: `Imported ${parsedCards.length} cards`,
            createdAt: Date.now(),
            updatedAt: Date.now()
        };

        const deckId = await saveDeck(deck);

        for (const { question, answer, imageUrl } of parsedCards) {
            const card = createCard(deckId, question, answer, imageUrl);
            await saveCard(card);
        }

        showToast(`Successfully imported ${parsedCards.length} cards!`, 'success');
        
        AppState.csvParsedCards = null;
        document.getElementById('csv-filename').textContent = '';
        document.getElementById('import-form').reset();
        
        AppState.currentDeckId = deckId;
        showDeckDetail(deckId);
    } catch (error) {
        console.error('Import error:', error);
        showToast('Failed to import cards', 'error');
    }
});

document.getElementById('import-text').addEventListener('input', (e) => {
    const text = e.target.value.trim();
    if (text) {
        const parsed = parseBulkImport(text);
        document.getElementById('import-preview').textContent = `${parsed.length} cards detected`;
    } else {
        document.getElementById('import-preview').textContent = '';
    }
});

document.getElementById('card-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const question = document.getElementById('card-question').value.trim();
    const answer = document.getElementById('card-answer').value.trim();
    const imageUrl = document.getElementById('card-image').value.trim();

    if (!question || !answer) {
        showToast('Question and answer are required', 'error');
        return;
    }

    try {
        if (AppState.currentCardId) {
            const cards = await getCardsByDeck(AppState.currentDeckId);
            const card = cards.find(c => c.id === AppState.currentCardId);
            card.question = sanitizeInput(question);
            card.answer = sanitizeInput(answer);
            card.imageUrl = imageUrl ? sanitizeInput(imageUrl) : null;
            card.updatedAt = Date.now();
            await saveCard(card);
            showToast('Card updated!', 'success');
        } else {
            const card = createCard(AppState.currentDeckId, question, answer, imageUrl);
            await saveCard(card);
            showToast('Card added!', 'success');
        }

        document.getElementById('card-modal').close();
        showDeckDetail(AppState.currentDeckId);
    } catch (error) {
        console.error('Card save error:', error);
        showToast('Failed to save card', 'error');
    }
});

// ==================== Initialization ====================
async function initApp() {
    try {
        await initDatabase();

        const savedTheme = localStorage.getItem('flashcard-theme');
        if (savedTheme === 'dark') {
            AppState.theme = 'dark';
            document.body.classList.add('dark');
            document.querySelector('[data-action="theme"]').textContent = '☀️';
        }

        await renderHomeScreen();
        console.log('FlashCard Master initialized successfully');
    } catch (error) {
        console.error('Initialization error:', error);
        showToast('Failed to initialize app. Please refresh.', 'error');
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
