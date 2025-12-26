// State
let credentials = { clientId: '', apiKey: '' };
let currentCursor = '';
let allItems = [];
let filteredItems = []; // Отфильтрованные товары
let totalItems = 0;
let sellerInfo = null; // Информация о продавце
let updatingItems = new Set(); // Set товаров, которые обновляются
let pendingUpdateItem = null; // Товар, ожидающий подтверждения обновления
let updatingPrices = new Map(); // Map: product_id -> { oldPrice, newPrice, currentPrice }
let updatingIndexes = new Map(); // Map: product_id -> { oldIndex, currentIndex }
let viewMode = 'cards'; // Режим отображения: 'cards' или 'list'
let selectedItems = new Set(); // Set выбранных товаров (product_id)
let sortBy = 'none'; // Сортировка: 'none', 'price_asc', 'price_desc', 'index', 'commission_fbs', 'commission_fbo', 'offer_id', 'product_id', 'new_price_asc', 'new_price_desc'
let sortOrder = 'asc'; // Порядок сортировки: 'asc' или 'desc'
let competitorPriceCache = new Map(); // Кэш для проверки участия товаров в стратегии: product_id -> { is_enabled, timestamp }

// Функции для работы с историей поиска
function getSearchHistory() {
    const historyJson = localStorage.getItem('ozon_search_history');
    return historyJson ? JSON.parse(historyJson) : [];
}

function saveSearchHistory(query) {
    if (!query || query.trim().length === 0) return;
    
    const history = getSearchHistory();
    const trimmedQuery = query.trim().toLowerCase();
    
    // Удаляем дубликаты
    const filteredHistory = history.filter(item => item.toLowerCase() !== trimmedQuery);
    
    // Добавляем в начало
    filteredHistory.unshift(trimmedQuery);
    
    // Ограничиваем историю последними 10 запросами
    if (filteredHistory.length > 10) {
        filteredHistory.splice(10);
    }
    
    localStorage.setItem('ozon_search_history', JSON.stringify(filteredHistory));
}

function clearSearchHistory() {
    localStorage.removeItem('ozon_search_history');
    updateSearchHistoryDisplay();
}

// Флаг для предотвращения скрытия истории при клике на неё
let preventHideSearchHistoryFlag = false;

// Предотвратить скрытие истории поиска
function preventHideSearchHistory() {
    preventHideSearchHistoryFlag = true;
    setTimeout(() => {
        preventHideSearchHistoryFlag = false;
    }, 100);
}

// Обновить отображение истории поиска
function updateSearchHistoryDisplay() {
    const dropdown = document.getElementById('searchHistoryDropdown');
    const list = document.getElementById('searchHistoryList');
    const searchInput = document.getElementById('filterSearch');
    
    if (!dropdown || !list || !searchInput) return;
    
    const history = getSearchHistory();
    const currentValue = searchInput.value.trim().toLowerCase();
    
    if (history.length === 0) {
        dropdown.classList.add('hidden');
        return;
    }
    
    // Фильтруем историю по текущему вводу
    const filteredHistory = history.filter(item => 
        item.toLowerCase().includes(currentValue) && item.toLowerCase() !== currentValue
    );
    
    if (filteredHistory.length === 0 && currentValue === '') {
        // Показываем всю историю, если поле пустое
        list.innerHTML = history.map((item, index) => {
            const escapedItem = item.replace(/'/g, "&#39;").replace(/"/g, "&quot;");
            return `
                <button type="button" onclick="selectSearchHistory('${escapedItem}')" 
                    class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100 transition flex items-center justify-between group">
                    <span class="text-sm text-gray-700">${item}</span>
                    <svg class="w-4 h-4 text-gray-400 group-hover:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path>
                    </svg>
                </button>
            `;
        }).join('');
    } else if (filteredHistory.length > 0) {
        // Показываем отфильтрованную историю
        list.innerHTML = filteredHistory.map((item, index) => {
            const escapedItem = item.replace(/'/g, "&#39;").replace(/"/g, "&quot;");
            return `
                <button type="button" onclick="selectSearchHistory('${escapedItem}')" 
                    class="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100 transition flex items-center justify-between group">
                    <span class="text-sm text-gray-700">${item}</span>
                    <svg class="w-4 h-4 text-gray-400 group-hover:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path>
                    </svg>
                </button>
            `;
        }).join('');
    } else {
        dropdown.classList.add('hidden');
        return;
    }
    
    dropdown.classList.remove('hidden');
}

// Показать историю поиска
function showSearchHistory() {
    updateSearchHistoryDisplay();
}

// Скрыть историю поиска
function hideSearchHistory() {
    if (preventHideSearchHistoryFlag) return;
    
    const dropdown = document.getElementById('searchHistoryDropdown');
    if (dropdown) {
        dropdown.classList.add('hidden');
    }
}

// Обработчик ввода в поле поиска
function onSearchInput() {
    applyFilters();
    updateSearchHistoryDisplay();
}

// Обработчик нажатия клавиш в поле поиска
function handleSearchKeydown(event) {
    if (event.key === 'Escape') {
        hideSearchHistory();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        // Можно добавить навигацию по истории клавиатурой
    }
}

// Выбрать запрос из истории
function selectSearchHistory(query) {
    preventHideSearchHistoryFlag = true;
    const searchInput = document.getElementById('filterSearch');
    if (searchInput) {
        searchInput.value = query;
        searchInput.focus();
        applyFilters();
        setTimeout(() => {
            hideSearchHistory();
            preventHideSearchHistoryFlag = false;
        }, 100);
    }
}

// Очистить поле поиска
function clearSearchInput() {
    const searchInput = document.getElementById('filterSearch');
    const clearBtn = document.getElementById('clearSearchBtn');
    
    if (searchInput) {
        searchInput.value = '';
        applyFilters();
    }
    
    if (clearBtn) {
        clearBtn.classList.add('hidden');
    }
    
    hideSearchHistory();
}

// Функции для работы с историей изменений цен
function getPriceHistory(productId) {
    const historyKey = `ozon_price_history_${productId}`;
    const historyJson = localStorage.getItem(historyKey);
    return historyJson ? JSON.parse(historyJson) : [];
}

function savePriceHistory(productId, oldPrice, newPrice, offerId) {
    const historyKey = `ozon_price_history_${productId}`;
    const history = getPriceHistory(productId);
    
    const historyEntry = {
        timestamp: new Date().toISOString(),
        oldPrice: oldPrice,
        newPrice: newPrice,
        offerId: offerId || '',
        productId: productId
    };
    
    history.unshift(historyEntry); // Добавляем в начало
    
    // Ограничиваем историю последними 50 записями
    if (history.length > 50) {
        history.splice(50);
    }
    
    localStorage.setItem(historyKey, JSON.stringify(history));
    return historyEntry;
}

function clearPriceHistory(productId) {
    const historyKey = `ozon_price_history_${productId}`;
    localStorage.removeItem(historyKey);
}

// Init
document.addEventListener('DOMContentLoaded', async () => {
    // Загружаем сохраненный режим просмотра
    const savedViewMode = localStorage.getItem('ozon_view_mode');
    if (savedViewMode === 'list' || savedViewMode === 'cards') {
        viewMode = savedViewMode;
    }
    
    const saved = localStorage.getItem('ozon_credentials');
    if (saved) {
        credentials = JSON.parse(saved);
        // Проверяем авторизацию при загрузке
        try {
            await checkSellerInfo();
            showMainScreen();
            // Устанавливаем режим просмотра после загрузки экрана
            setTimeout(() => setViewMode(viewMode), 100);
        } catch (error) {
            // Если авторизация не прошла, очищаем сохраненные данные
            localStorage.removeItem('ozon_credentials');
            credentials = { clientId: '', apiKey: '' };
        }
    }
    
    document.getElementById('authForm').addEventListener('submit', handleAuth);
    
    // Обработчик для кнопки очистки поиска
    const searchInput = document.getElementById('filterSearch');
    const clearBtn = document.getElementById('clearSearchBtn');
    if (searchInput && clearBtn) {
        searchInput.addEventListener('input', function() {
            if (this.value.trim().length > 0) {
                clearBtn.classList.remove('hidden');
            } else {
                clearBtn.classList.add('hidden');
            }
        });
        
        // Скрываем историю при потере фокуса
        searchInput.addEventListener('blur', function() {
            setTimeout(() => {
                if (!preventHideSearchHistoryFlag) {
                    hideSearchHistory();
                }
            }, 200);
        });
    }
    
    // Добавляем обработчики для счетчиков ID
    const offerIdsInput = document.getElementById('offerIds');
    const productIdsInput = document.getElementById('productIds');
    
    if (offerIdsInput) {
        offerIdsInput.addEventListener('input', updateIdCounters);
    }
    if (productIdsInput) {
        productIdsInput.addEventListener('input', updateIdCounters);
    }
    
    // Инициализируем кастомные dropdown
    initCustomSelects();
    
    // Наблюдаем за добавлением новых select элементов
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            mutation.addedNodes.forEach((node) => {
                if (node.nodeType === 1) { // Element node
                    if (node.tagName === 'SELECT' && !node.closest('.custom-select')) {
                        createCustomSelect(node);
                    } else {
                        const selects = node.querySelectorAll && node.querySelectorAll('select:not(.custom-select select)');
                        if (selects) {
                            selects.forEach(select => {
                                if (!select.closest('.custom-select')) {
                                    createCustomSelect(select);
                                }
                            });
                        }
                    }
                }
            });
        });
    });
    
    observer.observe(document.body, {
        childList: true,
        subtree: true
    });
});

// Инициализация кастомных выпадающих списков
function initCustomSelects() {
    document.querySelectorAll('select').forEach(select => {
        createCustomSelect(select);
    });
}

// Создать кастомный выпадающий список
function createCustomSelect(selectElement) {
    // Создаем контейнер
    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select';
    wrapper.setAttribute('data-select-id', selectElement.id);
    
    // Создаем кнопку
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'custom-select-button';
    
    const selectedText = document.createElement('span');
    selectedText.className = 'selected-text';
    selectedText.textContent = selectElement.options[selectElement.selectedIndex]?.text || '';
    
    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    
    // Добавляем класс статуса для visibility select
    if (selectElement.id === 'visibility') {
        const selectedValue = selectElement.options[selectElement.selectedIndex]?.value;
        if (selectedValue && selectedValue !== 'ALL') {
            button.classList.add(`status-${selectedValue}`);
        }
    }
    
    button.appendChild(selectedText);
    button.appendChild(arrow);
    
    // Создаем dropdown
    const dropdown = document.createElement('div');
    dropdown.className = 'custom-select-dropdown';
    
    const optionsContainer = document.createElement('div');
    optionsContainer.className = 'custom-select-options';
    
    // Обрабатываем опции и группы
    let currentGroup = null;
    let currentGroupContainer = null;
    
    Array.from(selectElement.options).forEach((option, index) => {
        if (option.parentElement.tagName === 'OPTGROUP') {
            const optgroup = option.parentElement;
            if (currentGroup !== optgroup) {
                currentGroup = optgroup;
                currentGroupContainer = document.createElement('div');
                currentGroupContainer.className = 'custom-select-group';
                
                const groupLabel = document.createElement('div');
                groupLabel.className = 'custom-select-group-label';
                groupLabel.textContent = optgroup.label;
                currentGroupContainer.appendChild(groupLabel);
                
                optionsContainer.appendChild(currentGroupContainer);
            }
        } else {
            currentGroup = null;
            currentGroupContainer = null;
        }
        
        const optionElement = document.createElement('div');
        optionElement.className = 'custom-select-option';
        optionElement.textContent = option.text;
        optionElement.setAttribute('data-value', option.value);
        
        // Добавляем класс статуса для visibility select
        if (selectElement.id === 'visibility' && option.value !== 'ALL') {
            optionElement.classList.add(`status-${option.value}`);
        }
        
        if (option.disabled) {
            optionElement.classList.add('disabled');
        }
        
        if (option.selected) {
            optionElement.classList.add('selected');
        }
        
        optionElement.addEventListener('click', (e) => {
            if (option.disabled) return;
            
            // Обновляем выбранное значение
            selectElement.value = option.value;
            selectedText.textContent = option.text;
            
            // Обновляем класс статуса для кнопки (visibility select)
            if (selectElement.id === 'visibility') {
                button.classList.remove(...Array.from(button.classList).filter(c => c.startsWith('status-')));
                if (option.value !== 'ALL') {
                    button.classList.add(`status-${option.value}`);
                }
            }
            
            // Обновляем визуальное выделение
            optionsContainer.querySelectorAll('.custom-select-option').forEach(opt => {
                opt.classList.remove('selected');
            });
            optionElement.classList.add('selected');
            
            // Закрываем dropdown
            button.classList.remove('active');
            dropdown.classList.remove('active');
            
            // Вызываем событие change
            const changeEvent = new Event('change', { bubbles: true });
            selectElement.dispatchEvent(changeEvent);
        });
        
        if (currentGroupContainer) {
            currentGroupContainer.appendChild(optionElement);
        } else {
            optionsContainer.appendChild(optionElement);
        }
    });
    
    dropdown.appendChild(optionsContainer);
    
    // Обработчик клика по кнопке
    button.addEventListener('click', (e) => {
        e.stopPropagation();
        
        // Закрываем все другие dropdown
        document.querySelectorAll('.custom-select-button').forEach(btn => {
            if (btn !== button) {
                btn.classList.remove('active');
                btn.nextElementSibling?.classList.remove('active');
            }
        });
        
        button.classList.toggle('active');
        dropdown.classList.toggle('active');
    });
    
    // Закрытие при клике вне dropdown
    document.addEventListener('click', (e) => {
        if (!wrapper.contains(e.target)) {
            button.classList.remove('active');
            dropdown.classList.remove('active');
        }
    });
    
    // Вставляем элементы
    selectElement.style.display = 'none';
    wrapper.appendChild(button);
    wrapper.appendChild(dropdown);
    selectElement.parentNode.insertBefore(wrapper, selectElement);
    wrapper.appendChild(selectElement);
    
    // Обновляем при программном изменении select
    const observer = new MutationObserver(() => {
        selectedText.textContent = selectElement.options[selectElement.selectedIndex]?.text || '';
        
        // Обновляем класс статуса для кнопки (visibility select)
        if (selectElement.id === 'visibility') {
            button.classList.remove(...Array.from(button.classList).filter(c => c.startsWith('status-')));
            const selectedValue = selectElement.options[selectElement.selectedIndex]?.value;
            if (selectedValue && selectedValue !== 'ALL') {
                button.classList.add(`status-${selectedValue}`);
            }
        }
        
        optionsContainer.querySelectorAll('.custom-select-option').forEach(opt => {
            opt.classList.remove('selected');
            if (opt.getAttribute('data-value') === selectElement.value) {
                opt.classList.add('selected');
            }
        });
    });
    
    observer.observe(selectElement, { attributes: true, attributeFilter: ['value'] });
    
    // Слушаем изменения через addEventListener
    selectElement.addEventListener('change', () => {
        selectedText.textContent = selectElement.options[selectElement.selectedIndex]?.text || '';
        
        // Обновляем класс статуса для кнопки (visibility select)
        if (selectElement.id === 'visibility') {
            button.classList.remove(...Array.from(button.classList).filter(c => c.startsWith('status-')));
            const selectedValue = selectElement.options[selectElement.selectedIndex]?.value;
            if (selectedValue && selectedValue !== 'ALL') {
                button.classList.add(`status-${selectedValue}`);
            }
        }
        
        optionsContainer.querySelectorAll('.custom-select-option').forEach(opt => {
            opt.classList.remove('selected');
            if (opt.getAttribute('data-value') === selectElement.value) {
                opt.classList.add('selected');
            }
        });
    });
}

async function handleAuth(e) {
    e.preventDefault();
    credentials.clientId = document.getElementById('clientId').value;
    credentials.apiKey = document.getElementById('apiKey').value;
    
    // Показываем индикатор загрузки
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Проверка...';
    
    try {
        // Проверяем авторизацию через API
        await checkSellerInfo();
        
        if (document.getElementById('rememberMe').checked) {
            localStorage.setItem('ozon_credentials', JSON.stringify(credentials));
        }
        
        showMainScreen();
    } catch (error) {
        // Показываем ошибку авторизации
        const errorDiv = document.createElement('div');
        errorDiv.className = 'mt-4 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm';
        errorDiv.textContent = error.message || 'Ошибка авторизации. Проверьте правильность Client-Id и Api-Key.';
        
        // Удаляем предыдущие ошибки
        const existingError = e.target.querySelector('.auth-error');
        if (existingError) existingError.remove();
        
        errorDiv.classList.add('auth-error');
        e.target.appendChild(errorDiv);
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
    }
}

// Проверка авторизации через API /v1/seller/info
async function checkSellerInfo() {
    try {
        const response = await fetch('https://api-seller.ozon.ru/v1/seller/info', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || `Ошибка ${response.status}: Неверные учетные данные`);
        }

        // Сохраняем информацию о продавце
        sellerInfo = data;
        return data;
    } catch (error) {
        // CORS hint
        if (error.message.includes('Failed to fetch') || error.name === 'TypeError') {
            throw new Error('Ошибка CORS: Браузер блокирует прямые запросы к API. Используйте прокси-сервер или расширение браузера.');
        }
        throw error;
    }
}

function showMainScreen() {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('mainScreen').classList.remove('hidden');
    document.getElementById('userInfo').classList.remove('hidden');
    document.getElementById('userInfo').classList.add('flex');
    document.getElementById('displayClientId').textContent = credentials.clientId.substring(0, 8) + '...';
    
    // Обновляем информацию о компании
    updateCompanyInfo();
}

function logout() {
    localStorage.removeItem('ozon_credentials');
    credentials = { clientId: '', apiKey: '' };
    sellerInfo = null;
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('mainScreen').classList.add('hidden');
    document.getElementById('userInfo').classList.add('hidden');
    clearResults();
}

// Обновление информации о компании в header
function updateCompanyInfo() {
    const companyNameElement = document.getElementById('companyName');
    
    if (!sellerInfo || !sellerInfo.company) {
        if (companyNameElement) {
            companyNameElement.textContent = 'Не загружено';
        }
        return;
    }
    
    const companyName = sellerInfo.company.name || sellerInfo.company.legal_name || 'Компания';
    
    if (companyNameElement) {
        companyNameElement.textContent = companyName;
    }
    
    // Обновляем содержимое popover
    updateCompanyPopover();
}

// Показать popover с информацией о компании
function showCompanyPopover() {
    const popover = document.getElementById('companyPopover');
    if (popover && sellerInfo) {
        popover.classList.remove('hidden');
    }
}

// Скрыть popover
function hideCompanyPopover() {
    const popover = document.getElementById('companyPopover');
    if (popover) {
        popover.classList.add('hidden');
    }
}

// Обновление содержимого popover с информацией о компании
function updateCompanyPopover() {
    if (!sellerInfo) return;
    
    const popoverContent = document.getElementById('companyPopoverContent');
    if (!popoverContent) return;
    
    const company = sellerInfo.company || {};
    const subscription = sellerInfo.subscription || {};
    const ratings = sellerInfo.ratings || [];
    
    let html = '<div class="space-y-4">';
    
    // Информация о компании
    html += '<div>';
    html += '<h4 class="font-bold text-gray-800 mb-2 flex items-center gap-2">';
    html += '<svg class="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">';
    html += '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"></path>';
    html += '</svg>Компания</h4>';
    html += '<div class="bg-gray-50 rounded-lg p-3 space-y-2 text-sm">';
    if (company.name) html += `<div class="flex justify-between"><span class="text-gray-600">Название:</span><span class="font-medium">${company.name}</span></div>`;
    if (company.legal_name) html += `<div class="flex justify-between"><span class="text-gray-600">Юр. название:</span><span class="font-medium">${company.legal_name}</span></div>`;
    if (company.inn) html += `<div class="flex justify-between"><span class="text-gray-600">ИНН:</span><span class="font-mono">${company.inn}</span></div>`;
    if (company.ogrn) html += `<div class="flex justify-between"><span class="text-gray-600">ОГРН:</span><span class="font-mono">${company.ogrn}</span></div>`;
    if (company.country) html += `<div class="flex justify-between"><span class="text-gray-600">Страна:</span><span class="font-medium">${company.country}</span></div>`;
    if (company.currency) html += `<div class="flex justify-between"><span class="text-gray-600">Валюта:</span><span class="font-medium">${company.currency}</span></div>`;
    if (company.ownership_form) html += `<div class="flex justify-between"><span class="text-gray-600">Форма собственности:</span><span class="font-medium">${company.ownership_form}</span></div>`;
    if (company.tax_system && company.tax_system !== 'UNKNOWN') {
        const taxSystemNames = {
            'OSNO': 'ОСНО',
            'USN': 'УСН',
            'NPD': 'НПД',
            'AUSN': 'АУСН',
            'PSN': 'ПСН'
        };
        html += `<div class="flex justify-between"><span class="text-gray-600">Система налогообложения:</span><span class="font-medium">${taxSystemNames[company.tax_system] || company.tax_system}</span></div>`;
    }
    html += '</div></div>';
    
    // Подписка
    if (subscription.type && subscription.type !== 'UNKNOWN' && subscription.type !== 'UNSPECIFIED') {
        html += '<div>';
        html += '<h4 class="font-bold text-gray-800 mb-2 flex items-center gap-2">';
        html += '<svg class="w-4 h-4 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">';
        html += '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"></path>';
        html += '</svg>Подписка</h4>';
        html += '<div class="bg-gray-50 rounded-lg p-3 text-sm">';
        const subscriptionNames = {
            'PREMIUM': 'Premium',
            'PREMIUM_LITE': 'Premium Lite',
            'PREMIUM_PLUS': 'Premium Plus',
            'PREMIUM_PRO': 'Premium Pro'
        };
        const subName = subscriptionNames[subscription.type] || subscription.type;
        html += `<div class="flex items-center gap-2">`;
        html += `<span class="font-medium">${subName}</span>`;
        if (subscription.is_premium) {
            html += `<span class="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">Premium</span>`;
        }
        html += `</div>`;
        html += '</div></div>';
    }
    
    // Рейтинги
    if (ratings.length > 0) {
        html += '<div>';
        html += '<h4 class="font-bold text-gray-800 mb-2 flex items-center gap-2">';
        html += '<svg class="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">';
        html += '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path>';
        html += '</svg>Рейтинги</h4>';
        html += '<div class="space-y-2">';
        ratings.slice(0, 3).forEach(rating => {
            const statusColors = {
                'OK': 'text-green-600',
                'WARNING': 'text-yellow-600',
                'CRITICAL': 'text-red-600',
                'UNKNOWN': 'text-gray-600'
            };
            const statusColor = statusColors[rating.status] || 'text-gray-600';
            html += `<div class="bg-gray-50 rounded-lg p-2 text-sm">`;
            html += `<div class="flex justify-between items-center mb-1">`;
            html += `<span class="font-medium">${rating.name || rating.rating}</span>`;
            if (rating.current_value) {
                html += `<span class="${statusColor} font-semibold">${rating.current_value.formatted || rating.current_value.value}</span>`;
            }
            html += `</div>`;
            if (rating.status && rating.status !== 'UNKNOWN') {
                const statusNames = {
                    'OK': 'Хороший',
                    'WARNING': 'Требует внимания',
                    'CRITICAL': 'Критичный'
                };
                html += `<div class="text-xs ${statusColor}">${statusNames[rating.status] || rating.status}</div>`;
            }
            html += `</div>`;
        });
        html += '</div></div>';
    }
    
    html += '</div>';
    popoverContent.innerHTML = html;
}

function togglePassword() {
    const input = document.getElementById('apiKey');
    const icon = document.getElementById('eyeIcon');
    if (input.type === 'password') {
        input.type = 'text';
        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"></path>';
    } else {
        input.type = 'password';
        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path>';
    }
}

function parseIds(text) {
    if (!text.trim()) return [];
    return text.split(/[\n,]/).map(s => s.trim()).filter(s => s);
}

// Функция расчета true_price (аналог GetTruePrice из C#)
function getTruePrice(marketingPrice, index) {
    if (!marketingPrice || marketingPrice === 0) return 0;
    return Math.round(marketingPrice * index * 100) / 100;
}

// Применение процента к цене (аналог ApplyPercent из C#)
function applyPercent(price, percent) {
    if (!price || price <= 0) return 0;
    return price * (1 - percent / 100);
}

// Расчет новой цены (аналог CalculateNewPrice из C#)
function calculateNewPrice(item, constantIndex = 0.91, percent = 2) {
    if (!item) {
        throw new Error('Объект товара не может быть null');
    }
    
    const price = item.price || {};
    const priceIndexes = item.price_indexes || {};
    
    if (!price.price) {
        throw new Error('Данные о цене отсутствуют');
    }
    
    if (!priceIndexes.ozon_index_data || !priceIndexes.ozon_index_data.min_price) {
        throw new Error('Отсутствуют данные об индексах цен');
    }
    
    const minPrice = priceIndexes.ozon_index_data.min_price;
    if (minPrice <= 0) {
        throw new Error('Минимальная цена Ozon равна 0 или меньше — деление невозможно');
    }
    
    if (constantIndex <= 0) {
        throw new Error('Коэффициент должен быть больше 0');
    }
    
    if (percent <= 0) {
        throw new Error('Процент должен быть больше 0');
    }
    
    const marketingPrice = price.marketing_seller_price || price.price;
    const truePrice = getTruePrice(marketingPrice, constantIndex);
    
    if (truePrice === 0) {
        throw new Error('Расчитанная truePrice равна 0');
    }
    
    const index = truePrice / minPrice;
    
    if (index === 0) {
        throw new Error('Расчитанный индекс равен 0 — деление невозможно');
    }
    
    const basePrice = marketingPrice / index;
    
    if (basePrice <= 0) {
        throw new Error('Рассчитанная базовая цена получилась меньше или равна 0');
    }
    
    const newPrice = applyPercent(basePrice, percent);
    
    // Сохраняем промежуточные значения для отображения в tooltip
    const calculationDetails = {
        marketingPrice: marketingPrice,
        constantIndex: constantIndex,
        truePrice: truePrice,
        minPrice: minPrice,
        index: index,
        basePrice: basePrice,
        percent: percent,
        newPrice: Math.round(newPrice)
    };
    
    return {
        price: Math.round(newPrice),
        details: calculationDetails
    };
}

// Расчет цены с Ozon Картой и комиссий
function calculateTruePrice(item, index) {
    const price = item.price || {};
    const commissions = item.commissions || {};
    
    // Получаем значения из комиссий
    const fboDeliv = commissions.fbo_deliv_to_customer_amount || 0;
    const fbsDirectMin = commissions.fbs_direct_flow_trans_min_amount || 0;
    const fbsDirectMax = commissions.fbs_direct_flow_trans_max_amount || 0;
    const fbsFirstMileMin = commissions.fbs_first_mile_min_amount || 0;
    const fbsFirstMileMax = commissions.fbs_first_mile_max_amount || 0;
    const salesPercent = commissions.sales_percent_fbs || 0;
    const itemPrice = price.price || 0;
    const acquiring = item.acquiring || 0;
    const marketingPrice = price.marketing_seller_price || 0;
    
    // Расчеты
    const ozonReward = itemPrice * salesPercent / 100;
    const maxCommission = ozonReward + acquiring + fbsFirstMileMax + fbsDirectMax + fboDeliv;
    const minCommission = ozonReward + acquiring + fbsFirstMileMin + fbsDirectMin + fboDeliv;
    const truePrice = getTruePrice(marketingPrice, index);
    
    // Сохраняем вычисленные значения в объект товара
    if (!item.calculated) {
        item.calculated = {};
    }
    item.calculated.ozonReward = Math.round(ozonReward * 100) / 100;
    item.calculated.maxCommission = Math.round(maxCommission * 100) / 100;
    item.calculated.minCommission = Math.round(minCommission * 100) / 100;
    item.calculated.truePrice = Math.round(truePrice * 100) / 100;
    item.calculated.priceIndex = index;
    
    return item;
}

// Обновление счетчика ID в реальном времени
function updateIdCounters() {
    const offerIds = parseIds(document.getElementById('offerIds').value);
    const productIds = parseIds(document.getElementById('productIds').value);
    
    const offerCountEl = document.getElementById('offerIdsCount');
    const productCountEl = document.getElementById('productIdsCount');
    
    if (offerCountEl) {
        const count = offerIds.length;
        offerCountEl.textContent = count > 0 ? `${count} / 100` : '';
        offerCountEl.className = count > 100 ? 'text-red-600 font-semibold' : count > 0 ? 'text-green-600' : 'text-gray-400';
    }
    
    if (productCountEl) {
        const count = productIds.length;
        productCountEl.textContent = count > 0 ? `${count} / 100` : '';
        productCountEl.className = count > 100 ? 'text-red-600 font-semibold' : count > 0 ? 'text-green-600' : 'text-gray-400';
    }
}

async function fetchPrices(useCursor = false) {
    if (!useCursor) {
        currentCursor = '';
        allItems = [];
    }

    const offerIds = parseIds(document.getElementById('offerIds').value);
    const productIds = parseIds(document.getElementById('productIds').value);
    const visibility = document.getElementById('visibility').value;
    const limit = parseInt(document.getElementById('limit').value) || 100;

    // Валидация количества ID
    try {
        if (offerIds.length > 100) {
            throw new Error('Максимум 100 артикулов за раз. Вы указали: ' + offerIds.length);
        }
        if (productIds.length > 100) {
            throw new Error('Максимум 100 Product ID за раз. Вы указали: ' + productIds.length);
        }
    } catch (validationError) {
        document.getElementById('errorState').classList.remove('hidden');
        document.getElementById('errorMessage').textContent = validationError.message;
        return;
    }

    // Show loading
    document.getElementById('loadingState').classList.remove('hidden');
    document.getElementById('errorState').classList.add('hidden');
    document.getElementById('emptyState').classList.add('hidden');
    if (!useCursor) document.getElementById('resultsGrid').innerHTML = '';

    const requestBody = {
        cursor: currentCursor,
        filter: {
            visibility: visibility
        },
        limit: Math.min(Math.max(limit, 1), 1000)
    };

    if (offerIds.length > 0) requestBody.filter.offer_id = offerIds;
    if (productIds.length > 0) requestBody.filter.product_id = productIds;

    try {
        const response = await fetch('https://api-seller.ozon.ru/v5/product/info/prices', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify(requestBody)
        });

        let data;
        try {
            data = await response.json();
        } catch (parseError) {
            throw new Error('Ошибка парсинга ответа от сервера');
        }
        
        document.getElementById('loadingState').classList.add('hidden');

        if (!response.ok) {
            // Улучшенная обработка ошибок Ozon API
            let errorMessage = `Ошибка ${response.status}`;
            
            if (data) {
                // Обработка специфичных ошибок Ozon API
                if (data.code) {
                    const errorCodes = {
                        'UNAUTHORIZED': 'Неверные учетные данные. Проверьте Client-Id и Api-Key.',
                        'FORBIDDEN': 'Доступ запрещен. Проверьте права доступа API ключа.',
                        'NOT_FOUND': 'Ресурс не найден.',
                        'BAD_REQUEST': 'Неверный запрос. Проверьте параметры фильтрации.',
                        'TOO_MANY_REQUESTS': 'Слишком много запросов. Попробуйте позже.',
                        'INTERNAL_ERROR': 'Внутренняя ошибка сервера Ozon.',
                        'VALIDATION_ERROR': 'Ошибка валидации данных.'
                    };
                    errorMessage = errorCodes[data.code] || `Код ошибки: ${data.code}`;
                }
                
                if (data.message) {
                    errorMessage = data.message;
                }
                
                if (data.error && data.error.message) {
                    errorMessage = data.error.message;
                }
                
                // Дополнительная информация об ошибке
                if (data.details) {
                    errorMessage += ' ' + JSON.stringify(data.details);
                }
            }
            
            throw new Error(errorMessage);
        }

        currentCursor = data.cursor || '';
        totalItems = data.total || 0;
        const newItems = data.items || [];
        
        // Вычисляем true_price для каждого товара
        const priceIndex = parseFloat(document.getElementById('priceIndex').value) || 0.91;
        const correctionIndex = parseFloat(document.getElementById('correctionIndex').value) || 0.91;
        const correctionPercent = parseFloat(document.getElementById('correctionPercent').value) || 2;
        
        newItems.forEach(item => {
            calculateTruePrice(item, priceIndex);
            
            // Вычисляем новую цену для корректировки
            try {
                const result = calculateNewPrice(item, correctionIndex, correctionPercent);
                if (!item.calculated) {
                    item.calculated = {};
                }
                item.calculated.newPrice = result.price;
                item.calculated.calculationDetails = result.details;
            } catch (error) {
                // Если не удалось рассчитать новую цену, просто не добавляем её
                console.warn('Не удалось рассчитать новую цену для товара:', item.product_id, error.message);
            }
        });
        
        allItems = [...allItems, ...newItems];

        renderResults();

        // Show load more button if there's more data
        const loadMoreBtn = document.getElementById('loadMoreBtn');
        if (currentCursor && allItems.length < totalItems) {
            loadMoreBtn.classList.remove('hidden');
        } else {
            loadMoreBtn.classList.add('hidden');
        }

    } catch (error) {
        document.getElementById('loadingState').classList.add('hidden');
        document.getElementById('errorState').classList.remove('hidden');
        document.getElementById('errorMessage').textContent = error.message || 'Ошибка соединения с API';
        
        // CORS hint
        if (error.message.includes('Failed to fetch') || error.name === 'TypeError') {
            document.getElementById('errorMessage').textContent = 'Ошибка CORS: Браузер блокирует прямые запросы к API. Используйте прокси-сервер или расширение браузера.';
        }
    }
}

function loadMore() {
    if (currentCursor) {
        fetchPrices(true);
    }
}

function renderResults() {
    const grid = document.getElementById('resultsGrid');
    
    // Применяем фильтры перед отображением
    applyFilters();
}

// Применить фильтры к товарам
function applyFilters() {
    const searchText = document.getElementById('filterSearch')?.value.toLowerCase() || '';
    
    // Сохраняем в историю поиска, если запрос не пустой
    if (searchText.trim().length > 0) {
        saveSearchHistory(searchText);
    }
    
    // Показываем/скрываем кнопку очистки
    const clearBtn = document.getElementById('clearSearchBtn');
    const searchInput = document.getElementById('filterSearch');
    if (clearBtn && searchInput) {
        if (searchInput.value.trim().length > 0) {
            clearBtn.classList.remove('hidden');
        } else {
            clearBtn.classList.add('hidden');
        }
    }
    
    const filterIndex = document.getElementById('filterIndex')?.value || '';
    const filterPriceMin = parseFloat(document.getElementById('filterPriceMin')?.value) || 0;
    const filterPriceMax = parseFloat(document.getElementById('filterPriceMax')?.value) || Infinity;
    const filterCommissionFBS = parseFloat(document.getElementById('filterCommissionFBS')?.value) || 0;
    const filterCommissionFBO = parseFloat(document.getElementById('filterCommissionFBO')?.value) || 0;
    const filterHasNewPrice = document.getElementById('filterHasNewPrice')?.value || '';
    const filterOzonActions = document.getElementById('filterOzonActions')?.value || '';
    
    filteredItems = allItems.filter(item => {
        const price = item.price || {};
        const indexes = item.price_indexes || {};
        const commissions = item.commissions || {};
        const marketing = item.marketing_actions || {};
        
        // Поиск по артикулу или Product ID
        if (searchText) {
            const offerId = (item.offer_id || '').toLowerCase();
            const productId = String(item.product_id || '').toLowerCase();
            if (!offerId.includes(searchText) && !productId.includes(searchText)) {
                return false;
            }
        }
        
        // Фильтр по индексу
        if (filterIndex && indexes.color_index !== filterIndex) {
            return false;
        }
        
        // Фильтр по цене
        const itemPrice = price.price || 0;
        if (itemPrice < filterPriceMin || itemPrice > filterPriceMax) {
            return false;
        }
        
        // Фильтр по комиссии FBS
        const commissionFBS = commissions.sales_percent_fbs || 0;
        if (commissionFBS < filterCommissionFBS) {
            return false;
        }
        
        // Фильтр по комиссии FBO
        const commissionFBO = commissions.sales_percent_fbo || 0;
        if (commissionFBO < filterCommissionFBO) {
            return false;
        }
        
        // Фильтр по наличию новой цены
        if (filterHasNewPrice === 'yes' && (!item.calculated || !item.calculated.newPrice)) {
            return false;
        }
        if (filterHasNewPrice === 'no' && item.calculated && item.calculated.newPrice) {
            return false;
        }
        
        // Фильтр по акциям Ozon
        if (filterOzonActions === 'yes' && !marketing.ozon_actions_exist) {
            return false;
        }
        if (filterOzonActions === 'no' && marketing.ozon_actions_exist) {
            return false;
        }
        
        return true;
    });
    
    // Применяем сортировку (без перерисовки, т.к. renderResults() вызовется позже)
    const sortSelect = document.getElementById('sortBy');
    if (sortSelect) {
        sortBy = sortSelect.value || 'none';
        if (sortBy !== 'none') {
            filteredItems.sort((a, b) => {
                let aValue, bValue;
                
                switch (sortBy) {
                    case 'price_asc':
                    case 'price_desc':
                        aValue = (a.price?.price || 0);
                        bValue = (b.price?.price || 0);
                        return sortBy === 'price_asc' ? aValue - bValue : bValue - aValue;
                        
                    case 'index':
                        const indexOrder = {
                            'SUPER': 1,
                            'GREEN': 2,
                            'YELLOW': 3,
                            'RED': 4,
                            'WITHOUT_INDEX': 5
                        };
                        aValue = indexOrder[a.price_indexes?.color_index] || 99;
                        bValue = indexOrder[b.price_indexes?.color_index] || 99;
                        return aValue - bValue;
                        
                    case 'commission_fbs':
                        aValue = (a.commissions?.sales_percent_fbs || 0);
                        bValue = (b.commissions?.sales_percent_fbs || 0);
                        return bValue - aValue;
                        
                    case 'commission_fbo':
                        aValue = (a.commissions?.sales_percent_fbo || 0);
                        bValue = (b.commissions?.sales_percent_fbo || 0);
                        return bValue - aValue;
                        
                    case 'offer_id':
                        aValue = (a.offer_id || '').toLowerCase();
                        bValue = (b.offer_id || '').toLowerCase();
                        return aValue.localeCompare(bValue);
                        
                    case 'product_id':
                        aValue = a.product_id || 0;
                        bValue = b.product_id || 0;
                        return aValue - bValue;
                        
                    case 'new_price_asc':
                    case 'new_price_desc':
                        aValue = (a.calculated?.newPrice || 0);
                        bValue = (b.calculated?.newPrice || 0);
                        if (aValue === 0 && bValue === 0) return 0;
                        if (aValue === 0) return 1;
                        if (bValue === 0) return -1;
                        return sortBy === 'new_price_asc' ? aValue - bValue : bValue - aValue;
                        
                    default:
                        return 0;
                }
            });
        }
    }
    
    // Отображаем результаты
    const grid = document.getElementById('resultsGrid');
    
    if (filteredItems.length === 0 && allItems.length > 0) {
        document.getElementById('emptyState').classList.remove('hidden');
        document.getElementById('emptyState').innerHTML = `
            <div class="bg-white rounded-2xl shadow-lg p-12 text-center">
                <svg class="w-20 h-20 text-gray-300 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z"></path>
                </svg>
                <p class="text-gray-500 font-medium">Товары не найдены</p>
                <p class="text-gray-400 text-sm mt-1">Попробуйте изменить параметры фильтрации</p>
            </div>
        `;
        document.getElementById('statsBar').classList.add('hidden');
        grid.innerHTML = '';
        return;
    }
    
    if (filteredItems.length === 0 && allItems.length === 0) {
        document.getElementById('emptyState').classList.remove('hidden');
        document.getElementById('statsBar').classList.add('hidden');
        grid.innerHTML = '';
        return;
    }

    document.getElementById('emptyState').classList.add('hidden');
    document.getElementById('statsBar').classList.remove('hidden');
    document.getElementById('statsBar').classList.add('grid');
    
    // Показываем панель фильтров и переключатель вида если есть товары
    if (allItems.length > 0) {
        document.getElementById('filtersBar').classList.remove('hidden');
        document.getElementById('viewModeToggle').classList.remove('hidden');
    }

    // Обновляем класс контейнера в зависимости от режима просмотра
    if (viewMode === 'list') {
        grid.className = 'space-y-3';
        grid.innerHTML = filteredItems.map((item, index) => renderProductRow(item, index)).join('');
    } else {
        grid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-4';
        grid.innerHTML = filteredItems.map((item, index) => renderProductCard(item, index)).join('');
    }
    
    updateStats();
    updateBulkActionsPanel();
    
    // Проверяем участие товаров в стратегии и обновляем кнопки
    checkAndUpdateCompetitorButtons();
}

// Переключить выбор товара
function toggleItemSelection(productId, checked) {
    if (checked) {
        selectedItems.add(productId);
    } else {
        selectedItems.delete(productId);
    }
    updateBulkActionsPanel();
}

// Выбрать все товары
function selectAllItems() {
    filteredItems.forEach(item => {
        selectedItems.add(item.product_id);
    });
    renderResults();
    updateBulkActionsPanel();
}

// Снять выделение со всех товаров
function deselectAllItems() {
    selectedItems.clear();
    renderResults();
    updateBulkActionsPanel();
}

// Обновить панель массовых действий
function updateBulkActionsPanel() {
    const panel = document.getElementById('bulkActionsPanel');
    const countSpan = document.getElementById('selectedCount');
    
    if (panel && countSpan) {
        if (selectedItems.size > 0) {
            panel.classList.remove('hidden');
            countSpan.textContent = selectedItems.size;
        } else {
            panel.classList.add('hidden');
        }
    }
    
    // Показываем кнопку экспорта если есть товары
    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) {
        if (allItems.length > 0) {
            exportBtn.classList.remove('hidden');
        } else {
            exportBtn.classList.add('hidden');
        }
    }
}

// Показать модальное окно экспорта
function showExportModal() {
    const modal = document.getElementById('exportModal');
    if (!modal) {
        showToast('Модальное окно экспорта не найдено', 'error');
        return;
    }
    
    const selectedCountEl = document.getElementById('exportSelectedCount');
    if (selectedCountEl) {
        selectedCountEl.textContent = selectedItems.size;
    }
    
    // Отключаем опцию выбранных товаров, если ничего не выбрано
    const selectedRadio = document.querySelector('input[name="exportType"][value="selected"]');
    if (selectedRadio) {
        if (selectedItems.size === 0) {
            selectedRadio.disabled = true;
            if (selectedRadio.parentElement) {
                selectedRadio.parentElement.classList.add('opacity-50');
            }
        } else {
            selectedRadio.disabled = false;
            if (selectedRadio.parentElement) {
                selectedRadio.parentElement.classList.remove('opacity-50');
            }
        }
    }
    
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

// Закрыть модальное окно экспорта
function closeExportModal() {
    const modal = document.getElementById('exportModal');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
}

// Подтвердить экспорт
function confirmExport() {
    const exportType = document.querySelector('input[name="exportType"]:checked')?.value || 'all';
    const exportFormat = document.querySelector('input[name="exportFormat"]:checked')?.value || 'csv';
    let itemsToExport = [];
    
    switch (exportType) {
        case 'all':
            itemsToExport = allItems;
            break;
        case 'filtered':
            itemsToExport = filteredItems;
            break;
        case 'selected':
            itemsToExport = filteredItems.filter(item => selectedItems.has(item.product_id));
            break;
    }
    
    if (itemsToExport.length === 0) {
        showToast('Нет товаров для экспорта', 'warning');
        return;
    }
    
    closeExportModal();
    
    if (exportFormat === 'excel') {
        exportToExcel(itemsToExport);
    } else {
        exportToCSV(itemsToExport);
    }
}

// Экспорт в CSV
function exportToCSV(items) {
    // Заголовки CSV
    const headers = [
        'Product ID',
        'Артикул',
        'Текущая цена',
        'Старая цена',
        'Мин. цена',
        'Маркетинговая цена',
        'Индекс',
        'Мин. Ozon цена',
        'Макс. Ozon цена',
        'Мин. внешняя цена',
        'Макс. внешняя цена',
        'Комиссия FBS (%)',
        'Комиссия FBO (%)',
        'Цена с Ozon Картой',
        'Ozon Reward',
        'Макс. комиссия',
        'Мин. комиссия',
        'Рассчитанная новая цена',
        'Базовая цена',
        'True Price',
        'Индекс расчета',
        'Процент расчета',
        'Акции Ozon'
    ];
    
    // Формируем строки данных
    const rows = items.map(item => {
        const price = item.price || {};
        const indexes = item.price_indexes || {};
        const commissions = item.commissions || {};
        const calculated = item.calculated || {};
        const marketing = item.marketing_actions || {};
        
        const indexLabel = getIndexLabel(indexes.color_index || 'WITHOUT_INDEX');
        
        return [
            item.product_id || '',
            item.offer_id || '',
            price.price || 0,
            price.old_price || 0,
            price.min_price || 0,
            price.marketing_seller_price || 0,
            indexLabel,
            indexes.ozon_index_data?.min_price || 0,
            indexes.ozon_index_data?.max_price || 0,
            indexes.external_index_data?.min_price || 0,
            indexes.external_index_data?.max_price || 0,
            commissions.sales_percent_fbs || 0,
            commissions.sales_percent_fbo || 0,
            calculated.truePrice || 0,
            calculated.ozonReward || 0,
            calculated.maxCommission || 0,
            calculated.minCommission || 0,
            calculated.newPrice || 0,
            calculated.calculationDetails?.basePrice || 0,
            calculated.calculationDetails?.truePrice || 0,
            calculated.calculationDetails?.constantIndex || 0,
            calculated.calculationDetails?.percent || 0,
            marketing.ozon_actions_exist ? 'Да' : 'Нет'
        ];
    });
    
    // Объединяем заголовки и данные
    const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => {
            // Экранируем кавычки и запятые
            const cellStr = String(cell || '');
            if (cellStr.includes(',') || cellStr.includes('"') || cellStr.includes('\n')) {
                return `"${cellStr.replace(/"/g, '""')}"`;
            }
            return cellStr;
        }).join(','))
    ].join('\n');
    
    // Добавляем BOM для правильного отображения кириллицы в Excel
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    
    // Создаем ссылку для скачивания
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    
    // Генерируем имя файла с датой и временем
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 19).replace(/:/g, '-').replace('T', '_');
    const fileName = `ozon_export_${dateStr}.csv`;
    link.setAttribute('download', fileName);
    
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToast(`Экспортировано ${items.length} товаров`, 'success');
}

// Экспорт в Excel (XLSX)
function exportToExcel(items) {
    // Для Excel используем CSV формат с расширением .xlsx
    // Браузеры не могут напрямую создавать настоящие XLSX файлы без библиотек
    // Поэтому создаем CSV с расширением .xlsx, который Excel откроет корректно
    
    // Заголовки CSV
    const headers = [
        'Product ID',
        'Артикул',
        'Текущая цена',
        'Старая цена',
        'Мин. цена',
        'Маркетинговая цена',
        'Индекс',
        'Мин. Ozon цена',
        'Макс. Ozon цена',
        'Мин. внешняя цена',
        'Макс. внешняя цена',
        'Комиссия FBS (%)',
        'Комиссия FBO (%)',
        'Цена с Ozon Картой',
        'Ozon Reward',
        'Макс. комиссия',
        'Мин. комиссия',
        'Рассчитанная новая цена',
        'Базовая цена',
        'True Price',
        'Индекс расчета',
        'Процент расчета',
        'Акции Ozon'
    ];
    
    // Формируем строки данных
    const rows = items.map(item => {
        const price = item.price || {};
        const indexes = item.price_indexes || {};
        const commissions = item.commissions || {};
        const calculated = item.calculated || {};
        const marketing = item.marketing_actions || {};
        
        const indexLabel = getIndexLabel(indexes.color_index || 'WITHOUT_INDEX');
        
        return [
            item.product_id || '',
            item.offer_id || '',
            price.price || 0,
            price.old_price || 0,
            price.min_price || 0,
            price.marketing_seller_price || 0,
            indexLabel,
            indexes.ozon_index_data?.min_price || 0,
            indexes.ozon_index_data?.max_price || 0,
            indexes.external_index_data?.min_price || 0,
            indexes.external_index_data?.max_price || 0,
            commissions.sales_percent_fbs || 0,
            commissions.sales_percent_fbo || 0,
            calculated.truePrice || 0,
            calculated.ozonReward || 0,
            calculated.maxCommission || 0,
            calculated.minCommission || 0,
            calculated.newPrice || 0,
            calculated.calculationDetails?.basePrice || 0,
            calculated.calculationDetails?.truePrice || 0,
            calculated.calculationDetails?.constantIndex || 0,
            calculated.calculationDetails?.percent || 0,
            marketing.ozon_actions_exist ? 'Да' : 'Нет'
        ];
    });
    
    // Объединяем заголовки и данные
    const csvContent = [
        headers.join(','),
        ...rows.map(row => row.map(cell => {
            // Экранируем кавычки и запятые
            const cellStr = String(cell || '');
            if (cellStr.includes(',') || cellStr.includes('"') || cellStr.includes('\n')) {
                return `"${cellStr.replace(/"/g, '""')}"`;
            }
            return cellStr;
        }).join(','))
    ].join('\n');
    
    // Добавляем BOM для правильного отображения кириллицы в Excel
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=utf-8;' });
    
    // Создаем ссылку для скачивания
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    
    // Генерируем имя файла с датой и временем
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 19).replace(/:/g, '-').replace('T', '_');
    const fileName = `ozon_export_${dateStr}.xlsx`;
    link.setAttribute('download', fileName);
    
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToast(`Экспортировано ${items.length} товаров в Excel`, 'success');
}

// Показать модальное окно подтверждения массового обновления
function showBulkConfirmModal() {
    const modal = document.getElementById('confirmBulkUpdateModal');
    const countSpan = document.getElementById('bulkConfirmCount');
    
    if (countSpan) {
        countSpan.textContent = selectedItems.size;
    }
    
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

// Закрыть модальное окно подтверждения массового обновления
function closeBulkConfirmModal() {
    const modal = document.getElementById('confirmBulkUpdateModal');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
}

// Подтвердить массовое обновление цен
async function confirmBulkPriceUpdate() {
    closeBulkConfirmModal();
    await executeBulkUpdate();
}

// Массовое обновление цен для выбранных товаров
async function bulkUpdatePrices() {
    if (selectedItems.size === 0) {
        showToast('Выберите товары для обновления', 'warning');
        return;
    }
    
    const selectedItemsArray = filteredItems.filter(item => selectedItems.has(item.product_id));
    
    // Проверяем, что у всех выбранных товаров есть рассчитанная новая цена
    const itemsWithoutPrice = selectedItemsArray.filter(item => !item.calculated || !item.calculated.newPrice);
    if (itemsWithoutPrice.length > 0) {
        showToast(`У ${itemsWithoutPrice.length} товаров не рассчитана новая цена`, 'warning');
        return;
    }
    
    // Показываем модальное окно подтверждения
    showBulkConfirmModal();
}

// Выполнить массовое обновление цен
async function executeBulkUpdate() {
    
    const selectedItemsArray = filteredItems.filter(item => selectedItems.has(item.product_id));
    
    // Показываем прогресс
    const progressModal = document.getElementById('bulkProgressModal');
    progressModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    
    const progressBar = document.getElementById('bulkProgressBar');
    const progressText = document.getElementById('bulkProgressText');
    const progressPercent = document.getElementById('bulkProgressPercent');
    const progressList = document.getElementById('bulkProgressList');
    
    let successCount = 0;
    let errorCount = 0;
    const total = selectedItemsArray.length;
    
    progressList.innerHTML = '';
    
    // Обновляем цены последовательно
    for (let i = 0; i < selectedItemsArray.length; i++) {
        const item = selectedItemsArray[i];
        const progress = Math.round(((i + 1) / total) * 100);
        
        progressBar.style.width = `${progress}%`;
        if (progressPercent) progressPercent.textContent = `${progress}%`;
        progressText.textContent = `Обработка ${i + 1} из ${total}...`;
        
        // Добавляем элемент в список прогресса
        const listItem = document.createElement('div');
        listItem.className = 'flex items-center justify-between p-2 bg-gray-50 rounded mb-1';
        listItem.id = `bulk-item-${item.product_id}`;
        listItem.innerHTML = `
            <span class="text-sm text-gray-700">${item.offer_id || `ID: ${item.product_id}`}</span>
            <div class="flex items-center gap-2">
                <svg class="animate-spin w-4 h-4 text-blue-600" fill="none" viewBox="0 0 24 24">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span class="text-xs text-gray-500">Обработка...</span>
            </div>
        `;
        progressList.appendChild(listItem);
        progressList.scrollTop = progressList.scrollHeight;
        
        try {
            const result = await setNewPrice(item, item.calculated.newPrice);
            
            if (result.result && result.result.length > 0) {
                const itemResult = result.result[0];
                if (itemResult.updated) {
                    const oldPrice = item.price?.price || item.price?.marketing_seller_price || 0;
                    
                    // Сохраняем в историю перед обновлением
                    savePriceHistory(item.product_id, oldPrice, item.calculated.newPrice, item.offer_id);
                    
                    // Запускаем проверку обновления цены
                    checkPriceUpdate(item, item.calculated.newPrice, oldPrice).then(() => {
                        successCount++;
                        updateProgressItem(item.product_id, true, null);
                    }).catch(() => {
                        errorCount++;
                        updateProgressItem(item.product_id, false, 'Ошибка проверки');
                    });
                    
                    const listItemEl = document.getElementById(`bulk-item-${item.product_id}`);
                    if (listItemEl) {
                        listItemEl.innerHTML = `
                            <span class="text-sm text-gray-700">${item.offer_id || `ID: ${item.product_id}`}</span>
                            <div class="flex items-center gap-2">
                                <svg class="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>
                                </svg>
                                <span class="text-xs text-green-600">Отправлено</span>
                            </div>
                        `;
                    }
                } else {
                    errorCount++;
                    const errors = itemResult.errors && itemResult.errors.length > 0 
                        ? itemResult.errors.map(e => e.message || e.code).join(', ')
                        : 'Неизвестная ошибка';
                    updateProgressItem(item.product_id, false, errors);
                }
            } else {
                errorCount++;
                updateProgressItem(item.product_id, false, 'Нет ответа от API');
            }
        } catch (error) {
            errorCount++;
            updateProgressItem(item.product_id, false, error.message);
        }
        
        // Небольшая задержка между запросами, чтобы не перегружать API
        if (i < selectedItemsArray.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 500));
        }
    }
    
    // Ждем завершения всех проверок (максимум 30 секунд)
    setTimeout(() => {
        progressBar.style.width = '100%';
        if (progressPercent) progressPercent.textContent = '100%';
        progressText.textContent = `Завершено: ${successCount} успешно, ${errorCount} ошибок`;
        
        setTimeout(() => {
            progressModal.classList.add('hidden');
            document.body.style.overflow = '';
            selectedItems.clear();
            renderResults();
            updateBulkActionsPanel();
            
            if (successCount > 0) {
                showToast(`Успешно обновлено ${successCount} товаров`, 'success');
            }
            if (errorCount > 0) {
                showToast(`Ошибок при обновлении: ${errorCount}`, 'error');
            }
        }, 2000);
    }, 30000);
}

// Обновить элемент в списке прогресса
function updateProgressItem(productId, success, errorMessage) {
    const listItem = document.getElementById(`bulk-item-${productId}`);
    if (!listItem) return;
    
    const item = filteredItems.find(i => i.product_id === productId);
    if (!item) return;
    
    if (success) {
        listItem.innerHTML = `
            <span class="text-sm text-gray-700">${item.offer_id || `ID: ${productId}`}</span>
            <div class="flex items-center gap-2">
                <svg class="w-4 h-4 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path>
                </svg>
                <span class="text-xs text-green-600 font-semibold">Успешно</span>
            </div>
        `;
    } else {
        listItem.innerHTML = `
            <span class="text-sm text-gray-700">${item.offer_id || `ID: ${productId}`}</span>
            <div class="flex items-center gap-2">
                <svg class="w-4 h-4 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                </svg>
                <span class="text-xs text-red-600 font-semibold" title="${errorMessage || 'Ошибка'}">Ошибка</span>
            </div>
        `;
    }
}

// Установить режим просмотра
function setViewMode(mode) {
    viewMode = mode;
    
    // Обновляем активную кнопку
    const cardsBtn = document.getElementById('viewCardsBtn');
    const listBtn = document.getElementById('viewListBtn');
    if (cardsBtn && listBtn) {
        cardsBtn.classList.toggle('active', mode === 'cards');
        listBtn.classList.toggle('active', mode === 'list');
    }
    
    // Сохраняем в localStorage
    localStorage.setItem('ozon_view_mode', mode);
    
    // Перерисовываем результаты
    renderResults();
    updateBulkActionsPanel();
}

// Применить сортировку (вызывается при изменении селекта)
function applySorting() {
    const sortSelect = document.getElementById('sortBy');
    if (!sortSelect) return;
    
    sortBy = sortSelect.value || 'none';
    
    // Сохраняем в localStorage
    localStorage.setItem('ozon_sort_by', sortBy);
    
    if (sortBy === 'none') {
        // Если сортировка отключена, переприменяем фильтры для восстановления исходного порядка
        applyFilters();
        return;
    }
    
    // Сортируем уже отфильтрованные товары
    filteredItems.sort((a, b) => {
        let aValue, bValue;
        
        switch (sortBy) {
            case 'price_asc':
            case 'price_desc':
                aValue = (a.price?.price || 0);
                bValue = (b.price?.price || 0);
                return sortBy === 'price_asc' ? aValue - bValue : bValue - aValue;
                
            case 'index':
                // Сортируем по индексу: SUPER > GREEN > YELLOW > RED > WITHOUT_INDEX
                const indexOrder = {
                    'SUPER': 1,
                    'GREEN': 2,
                    'YELLOW': 3,
                    'RED': 4,
                    'WITHOUT_INDEX': 5
                };
                aValue = indexOrder[a.price_indexes?.color_index] || 99;
                bValue = indexOrder[b.price_indexes?.color_index] || 99;
                return aValue - bValue;
                
            case 'commission_fbs':
                aValue = (a.commissions?.sales_percent_fbs || 0);
                bValue = (b.commissions?.sales_percent_fbs || 0);
                return bValue - aValue; // По убыванию (больше комиссия - выше)
                
            case 'commission_fbo':
                aValue = (a.commissions?.sales_percent_fbo || 0);
                bValue = (b.commissions?.sales_percent_fbo || 0);
                return bValue - aValue; // По убыванию (больше комиссия - выше)
                
            case 'offer_id':
                aValue = (a.offer_id || '').toLowerCase();
                bValue = (b.offer_id || '').toLowerCase();
                return aValue.localeCompare(bValue);
                
            case 'product_id':
                aValue = a.product_id || 0;
                bValue = b.product_id || 0;
                return aValue - bValue;
                
            case 'new_price_asc':
            case 'new_price_desc':
                aValue = (a.calculated?.newPrice || 0);
                bValue = (b.calculated?.newPrice || 0);
                // Товары без новой цены идут в конец
                if (aValue === 0 && bValue === 0) return 0;
                if (aValue === 0) return 1;
                if (bValue === 0) return -1;
                return sortBy === 'new_price_asc' ? aValue - bValue : bValue - aValue;
                
            default:
                return 0;
        }
    });
    
    // Перерисовываем результаты
    renderResults();
}

// Сбросить фильтры
function clearFilters() {
    const searchInput = document.getElementById('filterSearch');
    const clearBtn = document.getElementById('clearSearchBtn');
    
    if (searchInput) {
        searchInput.value = '';
    }
    if (clearBtn) {
        clearBtn.classList.add('hidden');
    }
    
    document.getElementById('filterIndex').value = '';
    document.getElementById('filterPriceMin').value = '';
    document.getElementById('filterPriceMax').value = '';
    document.getElementById('filterCommissionFBS').value = '';
    document.getElementById('filterCommissionFBO').value = '';
    document.getElementById('filterHasNewPrice').value = '';
    document.getElementById('filterOzonActions').value = '';
    const sortSelect = document.getElementById('sortBy');
    if (sortSelect) sortSelect.value = 'none';
    sortBy = 'none';
    hideSearchHistory();
    applyFilters();
}

// Проверить участие товара в стратегии ценообразования
async function checkCompetitorPriceAvailability(productId) {
    // Проверяем кэш (кэш действителен 5 минут)
    const cacheEntry = competitorPriceCache.get(productId);
    if (cacheEntry && Date.now() - cacheEntry.timestamp < 5 * 60 * 1000) {
        return cacheEntry.is_enabled;
    }
    
    try {
        const competitorData = await getCompetitorPrice(productId);
        const isEnabled = competitorData && competitorData.is_enabled === true;
        
        // Сохраняем в кэш
        competitorPriceCache.set(productId, {
            is_enabled: isEnabled,
            timestamp: Date.now()
        });
        
        return isEnabled;
    } catch (error) {
        // В случае ошибки считаем, что товар не участвует
        competitorPriceCache.set(productId, {
            is_enabled: false,
            timestamp: Date.now()
        });
        return false;
    }
}

// Проверить участие товаров в стратегии и обновить карточки
async function checkAndUpdateCompetitorButtons() {
    const itemsToCheck = filteredItems.filter(item => item.hasCompetitorPrice === undefined);
    
    if (itemsToCheck.length === 0) return;
    
    // Проверяем участие в стратегии для всех товаров параллельно (ограничиваем до 10 одновременно)
    const batchSize = 10;
    for (let i = 0; i < itemsToCheck.length; i += batchSize) {
        const batch = itemsToCheck.slice(i, i + batchSize);
        const promises = batch.map(async (item) => {
            const isEnabled = await checkCompetitorPriceAvailability(item.product_id);
            item.hasCompetitorPrice = isEnabled;
            
            // Обновляем кнопку в DOM
            const btnId = viewMode === 'list' 
                ? `competitorBtnRow_${item.product_id}`
                : `competitorBtn_${item.product_id}`;
            const button = document.getElementById(btnId);
            
            if (button) {
                if (isEnabled) {
                    button.style.display = '';
                } else {
                    button.style.display = 'none';
                }
            }
        });
        
        await Promise.all(promises);
    }
}

// Обновить конкретную карточку товара без полной перерисовки
function updateProductCard(productId) {
    const cardIndex = filteredItems.findIndex(item => item.product_id === productId);
    if (cardIndex === -1) return;
    
    const item = filteredItems[cardIndex];
    const grid = document.getElementById('resultsGrid');
    const cards = grid.querySelectorAll('.bg-white.rounded-xl');
    
    if (cards[cardIndex]) {
        const newCard = viewMode === 'list' 
            ? renderProductRow(item, cardIndex)
            : renderProductCard(item, cardIndex);
        cards[cardIndex].outerHTML = newCard;
    }
}

// Вспомогательные функции для работы с индексами
function getIndexColorClass(colorIndex) {
    const colorMap = {
        'SUPER': 'index-super',
        'GREEN': 'index-green',
        'YELLOW': 'index-yellow',
        'RED': 'index-red',
        'WITHOUT_INDEX': 'index-none'
    };
    return colorMap[colorIndex] || 'index-none';
}

function getIndexLabel(colorIndex) {
    const labelMap = {
        'SUPER': 'Супервыгодный',
        'GREEN': 'Выгодный',
        'YELLOW': 'Умеренный',
        'RED': 'Невыгодный',
        'WITHOUT_INDEX': 'Без индекса'
    };
    return labelMap[colorIndex] || 'Без индекса';
}

function renderProductCard(item, index) {
    const price = item.price || {};
    const indexes = item.price_indexes || {};
    const commissions = item.commissions || {};
    
    const indexColor = getIndexColorClass(indexes.color_index);
    const indexLabel = getIndexLabel(indexes.color_index);

    const currentPrice = price.price || 0;
    const oldPrice = price.old_price || 0;
    const discount = oldPrice > 0 ? Math.round((1 - currentPrice / oldPrice) * 100) : 0;
    
    // Переменные для tooltip расчета цены с Ozon Картой
    const itemPrice = price.price || 0;
    const salesPercent = commissions.sales_percent_fbs || 0;
    const acquiring = item.acquiring || 0;
    const fbsFirstMileMax = commissions.fbs_first_mile_max_amount || 0;
    const fbsDirectMax = commissions.fbs_direct_flow_trans_max_amount || 0;
    const fboDeliv = commissions.fbo_deliv_to_customer_amount || 0;
    const marketingPrice = price.marketing_seller_price || 0;

    return `
        <div class="bg-white rounded-xl shadow-md overflow-hidden card-hover transition-all duration-300 slide-in ${selectedItems.has(item.product_id) ? 'ring-2 ring-blue-500' : ''}" style="animation-delay: ${index * 50}ms">
            <div class="p-5">
                <div class="flex items-start justify-between mb-4">
                    <div class="flex-1">
                        <div class="flex items-center gap-2 mb-1">
                            <input type="checkbox" 
                                class="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 cursor-pointer" 
                                ${selectedItems.has(item.product_id) ? 'checked' : ''}
                                onchange="toggleItemSelection(${item.product_id}, this.checked)">
                            <span class="text-xs text-gray-400">ID: ${item.product_id}</span>
                            ${updatingItems.has(item.product_id) && updatingIndexes.has(item.product_id) ? `
                                <div class="flex items-center gap-2">
                                    <span class="${getIndexColorClass(updatingIndexes.get(item.product_id).oldIndex)} text-white text-xs px-2 py-0.5 rounded-full opacity-60 line-through">
                                        ${getIndexLabel(updatingIndexes.get(item.product_id).oldIndex)}
                                    </span>
                                    <svg class="w-4 h-4 text-blue-600 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path>
                                    </svg>
                                    <div class="relative">
                                        <span class="${indexColor} text-white text-xs px-2 py-0.5 rounded-full cursor-help relative group" 
                                              onmouseenter="showIndexTooltip(event, ${index}, '${indexes.color_index || ''}', ${indexes.ozon_index_data?.min_price || 0}, ${indexes.ozon_index_data?.max_price || 0}, ${indexes.external_index_data?.min_price || 0}, ${indexes.external_index_data?.max_price || 0})"
                                              onmouseleave="hideIndexTooltip('indexTooltip-${index}')">
                                            ${indexLabel}
                                        </span>
                                        ${updatingIndexes.get(item.product_id).currentIndex && updatingIndexes.get(item.product_id).currentIndex !== updatingIndexes.get(item.product_id).oldIndex ? `
                                            <div class="absolute -top-1 -right-1 w-3 h-3 bg-green-500 rounded-full border-2 border-white animate-pulse"></div>
                                        ` : ''}
                                    </div>
                                </div>
                            ` : `
                                <span class="${indexColor} text-white text-xs px-2 py-0.5 rounded-full cursor-help relative group" 
                                      onmouseenter="showIndexTooltip(event, ${index}, '${indexes.color_index || ''}', ${indexes.ozon_index_data?.min_price || 0}, ${indexes.ozon_index_data?.max_price || 0}, ${indexes.external_index_data?.min_price || 0}, ${indexes.external_index_data?.max_price || 0})"
                                      onmouseleave="hideIndexTooltip('indexTooltip-${index}')">
                                    ${indexLabel}
                                </span>
                            `}
                            ${indexes.ozon_index_data?.min_price ? `
                                <span class="${indexColor} text-white text-xs px-2 py-0.5 rounded-full font-semibold">
                                    Мин. Ozon: ${formatPrice(indexes.ozon_index_data.min_price)}
                                </span>
                            ` : ''}
                        </div>
                        <p class="text-sm text-gray-600 font-medium">${item.offer_id || 'Без артикула'}</p>
                    </div>
                    <div class="flex items-center gap-1">
                        ${getPriceHistory(item.product_id).length > 0 ? `
                            <button onclick='showPriceHistory(${item.product_id})' 
                                class="text-purple-600 hover:text-purple-800 p-2 hover:bg-purple-50 rounded-lg transition" 
                                title="История изменений цен">
                                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                                </svg>
                            </button>
                        ` : ''}
                        <div class="flex items-center gap-1">
                            ${item.hasCompetitorPrice !== false ? `
                            <button onclick='showCompetitorPrice(${item.product_id})' 
                                class="text-orange-600 hover:text-orange-800 p-2 hover:bg-orange-50 rounded-lg transition"
                                title="Просмотр у конкурента"
                                id="competitorBtn_${item.product_id}">
                                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                                </svg>
                            </button>
                            ` : ''}
                            <button onclick='showProductAttributes(${item.product_id})' 
                                class="text-green-600 hover:text-green-800 p-2 hover:bg-green-50 rounded-lg transition"
                                title="Характеристики товара">
                                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                                </svg>
                            </button>
                            <button onclick='showDetails(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                                class="text-blue-600 hover:text-blue-800 p-2 hover:bg-blue-50 rounded-lg transition">
                                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                                </svg>
                            </button>
                        </div>
                    </div>
                </div>
                
                <div class="bg-gray-50 rounded-xl p-4 mb-4 space-y-2 ${updatingItems.has(item.product_id) ? 'price-card-updating' : ''}">
                    <div class="flex items-baseline gap-3">
                        ${updatingItems.has(item.product_id) && updatingPrices.has(item.product_id) ? `
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-xl font-bold text-gray-400 line-through">${formatPrice(updatingPrices.get(item.product_id).oldPrice)}</span>
                                <svg class="w-5 h-5 text-blue-600 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path>
                                </svg>
                                <span class="text-2xl font-bold text-green-600">${formatPrice(updatingPrices.get(item.product_id).newPrice)}</span>
                                ${updatingPrices.get(item.product_id).currentPrice !== undefined && updatingPrices.get(item.product_id).currentPrice !== updatingPrices.get(item.product_id).oldPrice ? `
                                    <div class="flex items-center gap-1 text-xs text-blue-600">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path>
                                        </svg>
                                        <span class="font-semibold">${formatPrice(updatingPrices.get(item.product_id).currentPrice)}</span>
                                    </div>
                                ` : ''}
                            </div>
                        ` : `
                            <span class="text-2xl font-bold text-gray-900">${formatPrice(currentPrice)}</span>
                            ${oldPrice > currentPrice ? `
                                <span class="text-sm text-gray-400 line-through">${formatPrice(oldPrice)}</span>
                                <span class="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-medium">-${discount}%</span>
                            ` : ''}
                        `}
                    </div>
                    ${price.min_price ? `
                        <p class="text-xs text-gray-500">Мин. цена: ${formatPrice(price.min_price)}</p>
                    ` : ''}
                    ${item.calculated && item.calculated.truePrice > 0 ? `
                        <div class="pt-2 border-t border-gray-200">
                            <div class="flex items-center gap-2">
                                <span class="text-xs text-gray-600 font-medium">Цена с Ozon Картой:</span>
                                <span class="text-lg font-bold text-blue-600 cursor-help true-price-tooltip" 
                                      data-tooltip-id="tooltip-${index}"
                                      onmouseenter="showTruePriceTooltip(event, ${index}, ${itemPrice}, ${salesPercent}, ${item.calculated.ozonReward}, ${acquiring}, ${fbsFirstMileMax}, ${fbsDirectMax}, ${fboDeliv}, ${item.calculated.maxCommission}, ${marketingPrice}, ${item.calculated.priceIndex}, ${item.calculated.truePrice})"
                                      onmouseleave="hideTruePriceTooltip('tooltip-${index}')">
                                    ${formatPrice(item.calculated.truePrice)}
                                </span>
                            </div>
                        </div>
                    ` : ''}
                </div>
                
                <div class="grid grid-cols-2 gap-3 text-sm">
                    <div class="bg-blue-50 rounded-lg p-3">
                        <p class="text-xs text-blue-600 mb-1">Комиссия FBO</p>
                        <p class="font-semibold text-blue-800">${commissions.sales_percent_fbo || 0}%</p>
                    </div>
                    <div class="bg-purple-50 rounded-lg p-3">
                        <p class="text-xs text-purple-600 mb-1">Комиссия FBS</p>
                        <p class="font-semibold text-purple-800">${commissions.sales_percent_fbs || 0}%</p>
                    </div>
                </div>
                
                    ${item.marketing_actions?.ozon_actions_exist ? `
                    <div class="mt-3 flex items-center gap-2 text-xs text-green-600 bg-green-50 rounded-lg px-3 py-2">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                        </svg>
                        Доступны акции Ozon
                    </div>
                ` : ''}
                
                <div class="mt-3 flex flex-wrap gap-2">
                    ${price.auto_action_enabled ? '<span class="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full">Автоакции вкл.</span>' : ''}
                    ${item.volume_weight ? `<span class="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full">${item.volume_weight} кг</span>` : ''}
                    ${price.currency_code ? `<span class="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded-full">${price.currency_code}</span>` : ''}
                </div>
                
                ${updatingItems.has(item.product_id) ? `
                    <div class="mt-3 pt-3 border-t border-gray-200">
                        <div class="bg-gradient-to-r from-blue-50 to-blue-100 border-2 border-blue-300 rounded-lg p-4 shadow-lg">
                            <div class="flex items-center gap-3 mb-3">
                                <svg class="animate-spin w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24">
                                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                <div class="flex-1">
                                    <p class="text-sm font-bold text-blue-900">Обновление цены на Ozon</p>
                                    <p class="text-xs text-blue-700">Ожидание подтверждения...</p>
                                </div>
                            </div>
                            ${updatingPrices.has(item.product_id) ? `
                                <div class="bg-white rounded-lg p-3 border border-blue-200">
                                    <div class="flex items-center justify-between mb-2">
                                        <span class="text-xs text-gray-600 font-medium">Старая цена:</span>
                                        <span class="text-lg font-bold text-gray-400 line-through">${formatPrice(updatingPrices.get(item.product_id).oldPrice)}</span>
                                    </div>
                                    <div class="flex items-center justify-between mb-2">
                                        <span class="text-xs text-gray-600 font-medium">Новая цена:</span>
                                        <span class="text-xl font-bold text-green-600">${formatPrice(updatingPrices.get(item.product_id).newPrice)}</span>
                                    </div>
                                    ${updatingPrices.get(item.product_id).currentPrice !== undefined ? `
                                        <div class="flex items-center justify-between pt-2 border-t border-gray-200">
                                            <span class="text-xs text-blue-600 font-medium">Текущая на Ozon:</span>
                                            <span class="text-lg font-bold ${updatingPrices.get(item.product_id).currentPrice === updatingPrices.get(item.product_id).newPrice ? 'text-green-600' : 'text-blue-600'}">${formatPrice(updatingPrices.get(item.product_id).currentPrice)}</span>
                                        </div>
                                    ` : ''}
                                    <div class="mt-2 pt-2 border-t border-gray-200">
                                        <div class="flex items-center gap-2">
                                            <div class="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
                                                <div class="h-full bg-gradient-to-r from-blue-400 to-green-500 rounded-full price-progress-bar"></div>
                                            </div>
                                            <span class="text-xs text-gray-500">Проверка...</span>
                                        </div>
                                    </div>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                ` : ''}
                
                ${item.calculated && item.calculated.newPrice && !updatingItems.has(item.product_id) ? `
                    <div class="mt-3 pt-3 border-t border-gray-200">
                        <div class="flex items-center justify-between mb-2">
                            <span class="text-xs text-gray-600 font-medium">Рассчитанная новая цена:</span>
                            ${item.calculated.calculationDetails ? `
                                <span class="text-lg font-bold text-green-600 cursor-help relative group" 
                                      onmouseenter="showNewPriceTooltip(event, ${index}, ${item.calculated.calculationDetails.marketingPrice}, ${item.calculated.calculationDetails.constantIndex}, ${item.calculated.calculationDetails.truePrice}, ${item.calculated.calculationDetails.minPrice}, ${item.calculated.calculationDetails.index}, ${item.calculated.calculationDetails.basePrice}, ${item.calculated.calculationDetails.percent}, ${item.calculated.newPrice})"
                                      onmouseleave="hideNewPriceTooltip('newPriceTooltip-${index}')">
                                    ${formatPrice(item.calculated.newPrice)}
                                </span>
                            ` : `
                                <span class="text-lg font-bold text-green-600">${formatPrice(item.calculated.newPrice)}</span>
                            `}
                        </div>
                        <div class="flex gap-2">
                            <button onclick='showConfirmPriceModal(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                                class="flex-1 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-semibold text-sm transition flex items-center justify-center gap-2">
                                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path>
                                </svg>
                                Применить
                            </button>
                            <button onclick='refreshItemPrice(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                                class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-semibold text-sm transition flex items-center justify-center">
                                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
                                </svg>
                            </button>
                        </div>
                    </div>
                ` : ''}
                
                ${!item.calculated || !item.calculated.newPrice ? `
                    <div class="mt-3 pt-3 border-t border-gray-200">
                        <button onclick='refreshItemPrice(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                            class="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg font-semibold text-sm transition flex items-center justify-center gap-2">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
                            </svg>
                            Обновить
                        </button>
                    </div>
                ` : ''}
            </div>
        </div>
    `;
}

// Рендеринг товара в виде строки
function renderProductRow(item, index) {
    const price = item.price || {};
    const indexes = item.price_indexes || {};
    const commissions = item.commissions || {};
    
    const indexColor = getIndexColorClass(indexes.color_index);
    const indexLabel = getIndexLabel(indexes.color_index);
    
    const currentPrice = price.price || 0;
    const oldPrice = price.old_price || 0;
    const discount = oldPrice > 0 ? Math.round((1 - currentPrice / oldPrice) * 100) : 0;
    
    const itemPrice = price.price || 0;
    const salesPercent = commissions.sales_percent_fbs || 0;
    const acquiring = item.acquiring || 0;
    const fbsFirstMileMax = commissions.fbs_first_mile_max_amount || 0;
    const fbsDirectMax = commissions.fbs_direct_flow_trans_max_amount || 0;
    const fboDeliv = commissions.fbo_deliv_to_customer_amount || 0;
    const marketingPrice = price.marketing_seller_price || 0;
    
    return `
        <div class="bg-white rounded-xl shadow-md overflow-hidden card-hover transition-all duration-300 slide-in ${selectedItems.has(item.product_id) ? 'ring-2 ring-blue-500' : ''}" style="animation-delay: ${index * 50}ms">
            <div class="p-4">
                <div class="flex items-center gap-4">
                    <!-- Левая часть: ID и артикул -->
                    <div class="flex-shrink-0 w-48">
                        <div class="flex items-center gap-2 mb-1">
                            <input type="checkbox" 
                                class="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 cursor-pointer" 
                                ${selectedItems.has(item.product_id) ? 'checked' : ''}
                                onchange="toggleItemSelection(${item.product_id}, this.checked)">
                            <span class="text-xs text-gray-400">ID: ${item.product_id}</span>
                            ${updatingItems.has(item.product_id) && updatingIndexes.has(item.product_id) ? `
                                <div class="flex items-center gap-1">
                                    <span class="${getIndexColorClass(updatingIndexes.get(item.product_id).oldIndex)} text-white text-xs px-2 py-0.5 rounded-full opacity-60 line-through">
                                        ${getIndexLabel(updatingIndexes.get(item.product_id).oldIndex)}
                                    </span>
                                    <svg class="w-3 h-3 text-blue-600 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path>
                                    </svg>
                                    <div class="relative">
                                        <span class="${indexColor} text-white text-xs px-2 py-0.5 rounded-full">
                                            ${indexLabel}
                                        </span>
                                        ${updatingIndexes.get(item.product_id).currentIndex && updatingIndexes.get(item.product_id).currentIndex !== updatingIndexes.get(item.product_id).oldIndex ? `
                                            <div class="absolute -top-1 -right-1 w-2 h-2 bg-green-500 rounded-full border-2 border-white animate-pulse"></div>
                                        ` : ''}
                                    </div>
                                </div>
                            ` : `
                                <span class="${indexColor} text-white text-xs px-2 py-0.5 rounded-full cursor-help relative group" 
                                      onmouseenter="showIndexTooltip(event, ${index}, '${indexes.color_index || ''}', ${indexes.ozon_index_data?.min_price || 0}, ${indexes.ozon_index_data?.max_price || 0}, ${indexes.external_index_data?.min_price || 0}, ${indexes.external_index_data?.max_price || 0})"
                                      onmouseleave="hideIndexTooltip('indexTooltip-${index}')">
                                    ${indexLabel}
                                </span>
                            `}
                        </div>
                        <p class="text-sm font-medium text-gray-700">${item.offer_id || 'Без артикула'}</p>
                    </div>
                    
                    <!-- Центральная часть: Цены -->
                    <div class="flex-1 flex items-center gap-6">
                        <div class="flex items-center gap-3">
                            ${updatingItems.has(item.product_id) && updatingPrices.has(item.product_id) ? `
                                <div class="flex items-center gap-2">
                                    <span class="text-lg font-bold text-gray-400 line-through">${formatPrice(updatingPrices.get(item.product_id).oldPrice)}</span>
                                    <svg class="w-4 h-4 text-blue-600 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path>
                                    </svg>
                                    <span class="text-xl font-bold text-green-600">${formatPrice(updatingPrices.get(item.product_id).newPrice)}</span>
                                    ${updatingPrices.get(item.product_id).currentPrice !== undefined && updatingPrices.get(item.product_id).currentPrice !== updatingPrices.get(item.product_id).oldPrice ? `
                                        <div class="flex items-center gap-1 text-xs text-blue-600">
                                            <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path>
                                            </svg>
                                            <span class="font-semibold">${formatPrice(updatingPrices.get(item.product_id).currentPrice)}</span>
                                        </div>
                                    ` : ''}
                                </div>
                            ` : `
                                <div class="flex items-baseline gap-2">
                                    <span class="text-xl font-bold text-gray-900">${formatPrice(currentPrice)}</span>
                                    ${oldPrice > currentPrice ? `
                                        <span class="text-sm text-gray-400 line-through">${formatPrice(oldPrice)}</span>
                                        <span class="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-medium">-${discount}%</span>
                                    ` : ''}
                                </div>
                            `}
                        </div>
                        
                        ${item.calculated && item.calculated.truePrice > 0 ? `
                            <div class="flex items-center gap-2">
                                <span class="text-xs text-gray-600">Цена с Ozon Картой:</span>
                                <span class="text-lg font-bold text-blue-600 cursor-help true-price-tooltip" 
                                      data-tooltip-id="tooltip-${index}"
                                      onmouseenter="showTruePriceTooltip(event, ${index}, ${itemPrice}, ${salesPercent}, ${item.calculated.ozonReward}, ${acquiring}, ${fbsFirstMileMax}, ${fbsDirectMax}, ${fboDeliv}, ${item.calculated.maxCommission}, ${marketingPrice}, ${item.calculated.priceIndex}, ${item.calculated.truePrice})"
                                      onmouseleave="hideTruePriceTooltip('tooltip-${index}')">
                                    ${formatPrice(item.calculated.truePrice)}
                                </span>
                            </div>
                        ` : ''}
                        
                        ${item.calculated && item.calculated.newPrice && !updatingItems.has(item.product_id) ? `
                            <div class="flex items-center gap-2">
                                <span class="text-xs text-gray-600">Новая цена:</span>
                                ${item.calculated.calculationDetails ? `
                                    <span class="text-lg font-bold text-green-600 cursor-help relative group" 
                                          onmouseenter="showNewPriceTooltip(event, ${index}, ${item.calculated.calculationDetails.marketingPrice}, ${item.calculated.calculationDetails.constantIndex}, ${item.calculated.calculationDetails.truePrice}, ${item.calculated.calculationDetails.minPrice}, ${item.calculated.calculationDetails.index}, ${item.calculated.calculationDetails.basePrice}, ${item.calculated.calculationDetails.percent}, ${item.calculated.newPrice})"
                                          onmouseleave="hideNewPriceTooltip('newPriceTooltip-${index}')">
                                        ${formatPrice(item.calculated.newPrice)}
                                    </span>
                                ` : `
                                    <span class="text-lg font-bold text-green-600">${formatPrice(item.calculated.newPrice)}</span>
                                `}
                            </div>
                        ` : ''}
                    </div>
                    
                    <!-- Правая часть: Комиссии и действия -->
                    <div class="flex-shrink-0 w-48 flex items-center gap-4">
                        <div class="text-right">
                            <div class="text-xs text-gray-500">FBO: ${commissions.sales_percent_fbo || 0}%</div>
                            <div class="text-xs text-gray-500">FBS: ${commissions.sales_percent_fbs || 0}%</div>
                        </div>
                        
                        ${updatingItems.has(item.product_id) ? `
                            <div class="flex items-center gap-2 text-blue-600">
                                <svg class="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                <span class="text-xs font-medium">Обновление...</span>
                            </div>
                        ` : `
                            <div class="flex gap-2">
                                ${item.calculated && item.calculated.newPrice ? `
                                    <button onclick='showConfirmPriceModal(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                                        class="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-lg font-semibold text-xs transition flex items-center gap-1">
                                        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"></path>
                                        </svg>
                                        Применить
                                    </button>
                                    <button onclick='refreshItemPrice(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                                        class="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold text-xs transition flex items-center">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
                                        </svg>
                                    </button>
                                ` : `
                                    <button onclick='refreshItemPrice(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                                        class="bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-1.5 rounded-lg font-semibold text-xs transition flex items-center gap-1">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
                                        </svg>
                                        Обновить
                                    </button>
                                `}
                                ${getPriceHistory(item.product_id).length > 0 ? `
                                    <button onclick='showPriceHistory(${item.product_id})' 
                                        class="text-purple-600 hover:text-purple-800 p-1.5 hover:bg-purple-50 rounded-lg transition" 
                                        title="История изменений цен">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                                        </svg>
                                    </button>
                                ` : ''}
                                <div class="flex items-center gap-1">
                                    ${item.hasCompetitorPrice !== false ? `
                                    <button onclick='showCompetitorPrice(${item.product_id})' 
                                        class="text-orange-600 hover:text-orange-800 p-1.5 hover:bg-orange-50 rounded-lg transition"
                                        title="Просмотр у конкурента"
                                        id="competitorBtnRow_${item.product_id}">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                                        </svg>
                                    </button>
                                    ` : ''}
                                    <button onclick='showProductAttributes(${item.product_id})' 
                                        class="text-green-600 hover:text-green-800 p-1.5 hover:bg-green-50 rounded-lg transition"
                                        title="Характеристики товара">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                                        </svg>
                                    </button>
                                    <button onclick='showDetails(${JSON.stringify(item).replace(/'/g, "&#39;")})' 
                                        class="text-blue-600 hover:text-blue-800 p-1.5 hover:bg-blue-50 rounded-lg transition">
                                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                                        </svg>
                                    </button>
                                </div>
                            </div>
                        `}
                    </div>
                </div>
                
                ${updatingItems.has(item.product_id) ? `
                    <div class="mt-3 pt-3 border-t border-gray-200">
                        <div class="bg-gradient-to-r from-blue-50 to-blue-100 border-2 border-blue-300 rounded-lg p-3">
                            <div class="flex items-center gap-3 mb-2">
                                <svg class="animate-spin w-5 h-5 text-blue-600" fill="none" viewBox="0 0 24 24">
                                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                <div class="flex-1">
                                    <p class="text-xs font-bold text-blue-900">Обновление цены на Ozon</p>
                                </div>
                            </div>
                            ${updatingPrices.has(item.product_id) ? `
                                <div class="bg-white rounded-lg p-2 border border-blue-200 text-xs">
                                    <div class="flex items-center justify-between">
                                        <span class="text-gray-600">Старая:</span>
                                        <span class="font-bold text-gray-400 line-through">${formatPrice(updatingPrices.get(item.product_id).oldPrice)}</span>
                                    </div>
                                    <div class="flex items-center justify-between">
                                        <span class="text-gray-600">Новая:</span>
                                        <span class="font-bold text-green-600">${formatPrice(updatingPrices.get(item.product_id).newPrice)}</span>
                                    </div>
                                    ${updatingPrices.get(item.product_id).currentPrice !== undefined ? `
                                        <div class="flex items-center justify-between pt-1 border-t border-gray-200">
                                            <span class="text-blue-600">Текущая:</span>
                                            <span class="font-bold ${updatingPrices.get(item.product_id).currentPrice === updatingPrices.get(item.product_id).newPrice ? 'text-green-600' : 'text-blue-600'}">${formatPrice(updatingPrices.get(item.product_id).currentPrice)}</span>
                                        </div>
                                    ` : ''}
                                </div>
                            ` : ''}
                        </div>
                    </div>
                ` : ''}
            </div>
        </div>
    `;
}

function formatPrice(value) {
    if (!value) return '0 ₽';
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value);
}

// Показать tooltip с расчетом цены с Ozon Картой
function showTruePriceTooltip(event, index, itemPrice, salesPercent, ozonReward, acquiring, fbsFirstMileMax, fbsDirectMax, fboDeliv, maxCommission, marketingPrice, priceIndex, truePrice) {
    // Удаляем существующий tooltip если есть
    const existingTooltip = document.getElementById(`tooltip-${index}`);
    if (existingTooltip) {
        existingTooltip.remove();
    }
    
    const tooltip = document.createElement('div');
    tooltip.id = `tooltip-${index}`;
    tooltip.className = 'fixed bg-gray-900 text-white text-xs rounded-lg p-3 shadow-2xl pointer-events-none';
    tooltip.style.width = '280px';
    tooltip.style.zIndex = '99999';
    tooltip.style.opacity = '0';
    tooltip.style.transition = 'opacity 0.2s ease-in-out';
    
    tooltip.innerHTML = `
        <div class="font-semibold mb-2 pb-2 border-b border-gray-700">Расчет цены с Ozon Картой</div>
        <div class="space-y-1">
            <div class="flex justify-between"><span>Цена товара:</span><span>${formatPrice(itemPrice)}</span></div>
            <div class="flex justify-between"><span>Комиссия FBS (${salesPercent}%):</span><span>${formatPrice(ozonReward)}</span></div>
            <div class="flex justify-between"><span>Эквайринг:</span><span>${formatPrice(acquiring)}</span></div>
            <div class="flex justify-between"><span>FBS первая миля (макс):</span><span>${formatPrice(fbsFirstMileMax)}</span></div>
            <div class="flex justify-between"><span>FBS магистраль (макс):</span><span>${formatPrice(fbsDirectMax)}</span></div>
            <div class="flex justify-between"><span>FBO доставка:</span><span>${formatPrice(fboDeliv)}</span></div>
            <div class="flex justify-between pt-1 border-t border-gray-700"><span>Макс. комиссия:</span><span class="font-semibold">${formatPrice(maxCommission)}</span></div>
            <div class="flex justify-between"><span>Цена с акциями:</span><span>${formatPrice(marketingPrice)}</span></div>
            <div class="flex justify-between"><span>Индекс (${priceIndex}):</span><span>× ${priceIndex}</span></div>
            <div class="flex justify-between pt-1 border-t border-gray-700"><span class="font-semibold">Итоговая цена:</span><span class="font-bold text-blue-400">${formatPrice(truePrice)}</span></div>
        </div>
        <div class="absolute left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900" style="top: 100%;"></div>
    `;
    
    // Добавляем в body для корректного позиционирования
    document.body.appendChild(tooltip);
    
    // Вычисляем позицию tooltip
    const rect = event.target.getBoundingClientRect();
    
    // Получаем реальные размеры после добавления в DOM
    const tooltipRect = tooltip.getBoundingClientRect();
    
    // Определяем, показывать сверху или снизу
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const showBelow = spaceAbove < tooltipRect.height + 20 && spaceBelow > spaceAbove;
    
    let top, left, arrowPosition;
    
    if (showBelow) {
        // Показываем снизу
        top = rect.bottom + 8;
        arrowPosition = 'top';
    } else {
        // Показываем сверху
        top = rect.top - tooltipRect.height - 8;
        arrowPosition = 'bottom';
    }
    
    // Центрируем по горизонтали
    left = rect.left + (rect.width / 2);
    
    // Корректируем позицию по горизонтали если выходит за границы
    if (left - tooltipRect.width / 2 < 10) {
        left = 10 + tooltipRect.width / 2;
    }
    if (left + tooltipRect.width / 2 > window.innerWidth - 10) {
        left = window.innerWidth - 10 - tooltipRect.width / 2;
    }
    
    // Устанавливаем позицию
    tooltip.style.top = `${top}px`;
    tooltip.style.left = `${left}px`;
    tooltip.style.transform = 'translateX(-50%)';
    
    // Настраиваем стрелку
    const arrow = tooltip.querySelector('.absolute');
    if (arrow) {
        if (arrowPosition === 'top') {
            arrow.style.top = '-4px';
            arrow.style.borderTop = 'none';
            arrow.style.borderBottom = '4px solid #111827';
        } else {
            arrow.style.top = '100%';
            arrow.style.borderBottom = 'none';
            arrow.style.borderTop = '4px solid #111827';
        }
    }
    
    // Плавное появление
    requestAnimationFrame(() => {
        tooltip.style.opacity = '1';
    });
}

// Скрыть tooltip
function hideTruePriceTooltip(tooltipId) {
    const tooltip = document.getElementById(tooltipId);
    if (tooltip) {
        tooltip.style.opacity = '0';
        setTimeout(() => {
            tooltip.remove();
        }, 200);
    }
}

// Показать tooltip с расчетом новой цены
function showNewPriceTooltip(event, index, marketingPrice, constantIndex, truePrice, minPrice, calculatedIndex, basePrice, percent, newPrice) {
    // Удаляем существующий tooltip если есть
    const existingTooltip = document.getElementById(`newPriceTooltip-${index}`);
    if (existingTooltip) {
        existingTooltip.remove();
    }
    
    const tooltip = document.createElement('div');
    tooltip.id = `newPriceTooltip-${index}`;
    tooltip.className = 'fixed bg-gray-900 text-white text-xs rounded-lg p-3 shadow-2xl pointer-events-none';
    tooltip.style.width = '420px';
    tooltip.style.zIndex = '99999';
    tooltip.style.opacity = '0';
    tooltip.style.transition = 'opacity 0.2s ease-in-out';
    
    tooltip.innerHTML = `
        <div class="font-semibold mb-3 pb-2 border-b border-gray-700">Расчет новой цены</div>
        
        <!-- Формула -->
        <div class="mb-3 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <div class="text-xs text-gray-400 mb-2 font-semibold">Формула расчета:</div>
            <div class="text-xs text-white font-mono space-y-1.5">
                <div class="flex items-center gap-2">
                    <span class="text-gray-500">1.</span>
                    <span>truePrice = ${formatPrice(marketingPrice)} × ${constantIndex}</span>
                    <span class="text-blue-400 ml-auto">= ${formatPrice(truePrice)}</span>
                </div>
                <div class="flex items-center gap-2">
                    <span class="text-gray-500">2.</span>
                    <span>index = ${formatPrice(truePrice)} ÷ ${formatPrice(minPrice)}</span>
                    <span class="text-purple-400 ml-auto">= ${calculatedIndex.toFixed(4)}</span>
                </div>
                <div class="flex items-center gap-2">
                    <span class="text-gray-500">3.</span>
                    <span>basePrice = ${formatPrice(marketingPrice)} ÷ ${calculatedIndex.toFixed(4)}</span>
                    <span class="text-yellow-400 ml-auto">= ${formatPrice(basePrice)}</span>
                </div>
                <div class="flex items-center gap-2 pt-1 border-t border-gray-700 mt-1">
                    <span class="text-gray-500">4.</span>
                    <span>newPrice = ${formatPrice(basePrice)} × (1 - ${percent}% ÷ 100)</span>
                    <span class="text-green-400 font-bold ml-auto">= ${formatPrice(newPrice)}</span>
                </div>
            </div>
        </div>
        
        <div class="space-y-1.5">
            <div class="flex justify-between items-start">
                <span class="text-gray-300">Цена с акциями (marketing_seller_price):</span>
                <span class="font-medium text-right ml-2">${formatPrice(marketingPrice)}</span>
            </div>
            <div class="flex justify-between items-start">
                <span class="text-gray-300">Индекс корректировки:</span>
                <span class="font-medium text-right ml-2">${constantIndex}</span>
            </div>
            <div class="flex justify-between items-start pt-1 border-t border-gray-700">
                <span class="text-gray-300">True Price (marketingPrice × index):</span>
                <span class="font-semibold text-blue-400 text-right ml-2">${formatPrice(truePrice)}</span>
            </div>
            <div class="flex justify-between items-start">
                <span class="text-gray-300">Мин. цена Ozon (ozon_index_data.min_price):</span>
                <span class="font-medium text-right ml-2">${formatPrice(minPrice)}</span>
            </div>
            <div class="flex justify-between items-start pt-1 border-t border-gray-700">
                <span class="text-gray-300">Индекс (truePrice ÷ minPrice):</span>
                <span class="font-semibold text-purple-400 text-right ml-2">${calculatedIndex.toFixed(4)}</span>
            </div>
            <div class="flex justify-between items-start">
                <span class="text-gray-300">Базовая цена (marketingPrice ÷ index):</span>
                <span class="font-semibold text-yellow-400 text-right ml-2">${formatPrice(basePrice)}</span>
            </div>
            <div class="flex justify-between items-start">
                <span class="text-gray-300">Процент корректировки:</span>
                <span class="font-medium text-right ml-2">${percent}%</span>
            </div>
            <div class="flex justify-between items-start pt-1 border-t border-gray-700">
                <span class="text-gray-300 font-semibold">Итоговая цена (basePrice × (1 - percent/100)):</span>
                <span class="font-bold text-green-400 text-lg text-right ml-2">${formatPrice(newPrice)}</span>
            </div>
        </div>
        <div class="absolute left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900" style="top: 100%;"></div>
    `;
    
    // Добавляем в body для корректного позиционирования
    document.body.appendChild(tooltip);
    
    // Вычисляем позицию tooltip
    const rect = event.target.getBoundingClientRect();
    
    // Получаем реальные размеры после добавления в DOM
    const tooltipRect = tooltip.getBoundingClientRect();
    
    // Определяем, показывать сверху или снизу
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const showBelow = spaceAbove < tooltipRect.height + 20 && spaceBelow > spaceAbove;
    
    let top, left, arrowPosition;
    
    if (showBelow) {
        // Показываем снизу
        top = rect.bottom + 8;
        arrowPosition = 'top';
    } else {
        // Показываем сверху
        top = rect.top - tooltipRect.height - 8;
        arrowPosition = 'bottom';
    }
    
    // Центрируем по горизонтали
    left = rect.left + (rect.width / 2);
    
    // Корректируем позицию по горизонтали если выходит за границы
    if (left - tooltipRect.width / 2 < 10) {
        left = 10 + tooltipRect.width / 2;
    }
    if (left + tooltipRect.width / 2 > window.innerWidth - 10) {
        left = window.innerWidth - 10 - tooltipRect.width / 2;
    }
    
    // Устанавливаем позицию
    tooltip.style.top = `${top}px`;
    tooltip.style.left = `${left}px`;
    tooltip.style.transform = 'translateX(-50%)';
    
    // Настраиваем стрелку
    const arrow = tooltip.querySelector('.absolute');
    if (arrow) {
        if (arrowPosition === 'top') {
            arrow.style.top = '-4px';
            arrow.style.borderTop = 'none';
            arrow.style.borderBottom = '4px solid #111827';
        } else {
            arrow.style.top = '100%';
            arrow.style.borderBottom = 'none';
            arrow.style.borderTop = '4px solid #111827';
        }
    }
    
    // Плавное появление
    requestAnimationFrame(() => {
        tooltip.style.opacity = '1';
    });
}

// Скрыть tooltip новой цены
function hideNewPriceTooltip(tooltipId) {
    const tooltip = document.getElementById(tooltipId);
    if (tooltip) {
        tooltip.style.opacity = '0';
        setTimeout(() => {
            tooltip.remove();
        }, 200);
    }
}

// Показать tooltip с данными индексов
function showIndexTooltip(event, index, colorIndex, ozonMinPrice, ozonMaxPrice, externalMinPrice, externalMaxPrice) {
    // Удаляем существующий tooltip если есть
    const existingTooltip = document.getElementById(`indexTooltip-${index}`);
    if (existingTooltip) {
        existingTooltip.remove();
    }
    
    if (!colorIndex || colorIndex === '') {
        return;
    }
    
    const tooltip = document.createElement('div');
    tooltip.id = `indexTooltip-${index}`;
    tooltip.className = 'fixed bg-gray-900 text-white text-xs rounded-lg p-3 shadow-2xl pointer-events-none';
    tooltip.style.width = '360px';
    tooltip.style.zIndex = '99999';
    tooltip.style.opacity = '0';
    tooltip.style.transition = 'opacity 0.2s ease-in-out';
    
    const colorIndexNames = {
        'SUPER': 'Супервыгодный',
        'GREEN': 'Выгодный',
        'YELLOW': 'Умеренный',
        'RED': 'Невыгодный',
        'WITHOUT_INDEX': 'Без индекса'
    };
    
    const colorIndexColors = {
        'SUPER': 'text-purple-400',
        'GREEN': 'text-green-400',
        'YELLOW': 'text-yellow-400',
        'RED': 'text-red-400',
        'WITHOUT_INDEX': 'text-gray-400'
    };
    
    let html = `
        <div class="font-semibold mb-3 pb-2 border-b border-gray-700">Информация об индексах цен</div>
        <div class="space-y-3">
            <div>
                <div class="flex items-center justify-between mb-2">
                    <span class="text-gray-300">Итоговый индекс:</span>
                    <span class="${colorIndexColors[colorIndex] || 'text-gray-400'} font-bold">${colorIndexNames[colorIndex] || colorIndex}</span>
                </div>
            </div>
    `;
    
    // Данные индекса Ozon
    if (ozonMinPrice > 0 || ozonMaxPrice > 0) {
        html += `
            <div class="bg-gray-800 rounded-lg p-2 border border-gray-700">
                <div class="text-gray-400 mb-1.5 font-semibold text-xs">Индекс цен на Ozon:</div>
                <div class="space-y-1">
                    ${ozonMinPrice > 0 ? `
                        <div class="flex justify-between">
                            <span class="text-gray-300">Мин. цена:</span>
                            <span class="font-medium">${formatPrice(ozonMinPrice)}</span>
                        </div>
                    ` : ''}
                    ${ozonMaxPrice > 0 ? `
                        <div class="flex justify-between">
                            <span class="text-gray-300">Макс. цена:</span>
                            <span class="font-medium">${formatPrice(ozonMaxPrice)}</span>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }
    
    // Данные внешнего индекса (конкуренты)
    if (externalMinPrice > 0 || externalMaxPrice > 0) {
        html += `
            <div class="bg-gray-800 rounded-lg p-2 border border-gray-700">
                <div class="text-gray-400 mb-1.5 font-semibold text-xs">Индекс цен у конкурентов:</div>
                <div class="space-y-1">
                    ${externalMinPrice > 0 ? `
                        <div class="flex justify-between">
                            <span class="text-gray-300">Мин. цена:</span>
                            <span class="font-medium">${formatPrice(externalMinPrice)}</span>
                        </div>
                    ` : ''}
                    ${externalMaxPrice > 0 ? `
                        <div class="flex justify-between">
                            <span class="text-gray-300">Макс. цена:</span>
                            <span class="font-medium">${formatPrice(externalMaxPrice)}</span>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }
    
    html += `
        </div>
        <div class="absolute left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900" style="top: 100%;"></div>
    `;
    
    tooltip.innerHTML = html;
    
    // Добавляем в body для корректного позиционирования
    document.body.appendChild(tooltip);
    
    // Вычисляем позицию tooltip
    const rect = event.target.getBoundingClientRect();
    
    // Получаем реальные размеры после добавления в DOM
    const tooltipRect = tooltip.getBoundingClientRect();
    
    // Определяем, показывать сверху или снизу
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const showBelow = spaceAbove < tooltipRect.height + 20 && spaceBelow > spaceAbove;
    
    let top, left, arrowPosition;
    
    if (showBelow) {
        // Показываем снизу
        top = rect.bottom + 8;
        arrowPosition = 'top';
    } else {
        // Показываем сверху
        top = rect.top - tooltipRect.height - 8;
        arrowPosition = 'bottom';
    }
    
    // Центрируем по горизонтали
    left = rect.left + (rect.width / 2);
    
    // Корректируем позицию по горизонтали если выходит за границы
    if (left - tooltipRect.width / 2 < 10) {
        left = 10 + tooltipRect.width / 2;
    }
    if (left + tooltipRect.width / 2 > window.innerWidth - 10) {
        left = window.innerWidth - 10 - tooltipRect.width / 2;
    }
    
    // Устанавливаем позицию
    tooltip.style.top = `${top}px`;
    tooltip.style.left = `${left}px`;
    tooltip.style.transform = 'translateX(-50%)';
    
    // Настраиваем стрелку
    const arrow = tooltip.querySelector('.absolute');
    if (arrow) {
        if (arrowPosition === 'top') {
            arrow.style.top = '-4px';
            arrow.style.borderTop = 'none';
            arrow.style.borderBottom = '4px solid #111827';
        } else {
            arrow.style.top = '100%';
            arrow.style.borderBottom = 'none';
            arrow.style.borderTop = '4px solid #111827';
        }
    }
    
    // Плавное появление
    requestAnimationFrame(() => {
        tooltip.style.opacity = '1';
    });
}

// Скрыть tooltip индексов
function hideIndexTooltip(tooltipId) {
    const tooltip = document.getElementById(tooltipId);
    if (tooltip) {
        tooltip.style.opacity = '0';
        setTimeout(() => {
            tooltip.remove();
        }, 200);
    }
}

// Обновление цены товара через API (аналог SetNewPrice из C#)
async function setNewPrice(item, newPrice) {
    const price = item.price || {};
    const correctionIndex = parseFloat(document.getElementById('correctionIndex').value) || 0.91;
    const correctionPercent = parseFloat(document.getElementById('correctionPercent').value) || 2;
    
    // Пересчитываем новую цену с текущими параметрами
    let calculatedNewPrice = newPrice;
    try {
        const result = calculateNewPrice(item, correctionIndex, correctionPercent);
        calculatedNewPrice = result.price;
    } catch (error) {
        throw new Error('Не удалось рассчитать новую цену: ' + error.message);
    }
    
    const roundedNewPrice = Math.round(calculatedNewPrice);
    const oldPrice = price.marketing_seller_price || price.price || 0;
    
    // Проверка минимальной разницы со старой ценой
    if (oldPrice > 0) {
        let minDifference;
        if (roundedNewPrice < 400) {
            minDifference = 20;
        } else if (roundedNewPrice <= 10000) {
            minDifference = roundedNewPrice * 0.05;
        } else {
            minDifference = 500;
        }
        
        if (oldPrice - roundedNewPrice < minDifference) {
            // Старая цена должна быть больше новой на минимум minDifference
            // Но мы не можем изменить старую цену, поэтому просто предупреждаем
            console.warn(`Разница между старой и новой ценой меньше минимальной (${minDifference})`);
        }
    }
    
    // Формируем запрос
    const requestBody = {
        prices: [{
            auto_action_enabled: "UNKNOWN",
            auto_add_to_ozon_actions_list_enabled: "UNKNOWN",
            currency_code: price.currency_code || "RUB",
            min_price: roundedNewPrice.toString(),
            min_price_for_auto_actions_enabled: true,
            net_price: Math.round(price.net_price || 0).toString(),
            offer_id: item.offer_id || "",
            old_price: "0",
            price: roundedNewPrice.toString(),
            price_strategy_enabled: "UNKNOWN",
            product_id: item.product_id,
            quant_size: 1,
            vat: (price.vat || 0).toString()
        }]
    };
    
    try {
        const response = await fetch('https://api-seller.ozon.ru/v1/product/import/prices', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify(requestBody)
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            let errorMessage = `Ошибка ${response.status}`;
            if (data.message) {
                errorMessage = data.message;
            }
            if (data.errors && data.errors.length > 0) {
                errorMessage = data.errors.map(e => e.message || e.code).join(', ');
            }
            throw new Error(errorMessage);
        }
        
        return data;
    } catch (error) {
        if (error.message.includes('Failed to fetch') || error.name === 'TypeError') {
            throw new Error('Ошибка CORS: Браузер блокирует прямые запросы к API. Используйте прокси-сервер или расширение браузера.');
        }
        throw error;
    }
}

// Показать модальное окно подтверждения обновления цены
function showConfirmPriceModal(item) {
    if (!item.calculated || !item.calculated.newPrice) {
        showToast('Не удалось рассчитать новую цену для этого товара', 'error');
        return;
    }
    
    pendingUpdateItem = item;
    const modal = document.getElementById('confirmPriceModal');
    const productName = item.offer_id || `Product ID: ${item.product_id}`;
    const currentPrice = item.price?.price || item.price?.marketing_seller_price || 0;
    const newPrice = item.calculated.newPrice;
    
    document.getElementById('confirmProductName').textContent = productName;
    document.getElementById('confirmCurrentPrice').textContent = formatPrice(currentPrice);
    document.getElementById('confirmNewPrice').textContent = formatPrice(newPrice);
    
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

// Закрыть модальное окно подтверждения
function closeConfirmModal() {
    const modal = document.getElementById('confirmPriceModal');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
    pendingUpdateItem = null;
}

// Подтвердить обновление цены
async function confirmPriceUpdate() {
    if (!pendingUpdateItem) return;
    
    // Находим актуальный товар в массиве allItems
    const actualItem = allItems.find(i => i.product_id === pendingUpdateItem.product_id);
    if (!actualItem) {
        showToast('Товар не найден в списке', 'error');
        closeConfirmModal();
        return;
    }
    
    closeConfirmModal();
    await applyPriceCorrection(actualItem);
}

// Проверка обновления цены с повторными запросами
async function checkPriceUpdate(item, expectedPrice, oldPrice, maxAttempts = 10, delay = 2000) {
    const itemId = item.product_id;
    updatingItems.add(itemId);
    
    // Сохраняем старую и новую цену для отображения
    updatingPrices.set(itemId, { oldPrice: oldPrice, newPrice: expectedPrice });
    
    // Сохраняем старый индекс для отслеживания изменений
    const oldIndex = item.price_indexes?.color_index || 'WITHOUT_INDEX';
    updatingIndexes.set(itemId, { oldIndex: oldIndex, currentIndex: oldIndex });
    
    renderResults(); // Обновляем отображение для показа индикатора
    
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            // Запрашиваем актуальные данные о цене товара
            const offerIds = item.offer_id ? [item.offer_id] : [];
            const productIds = [item.product_id];
            
            const requestBody = {
                filter: {
                    visibility: 'ALL'
                },
                limit: 1
            };
            
            if (offerIds.length > 0) requestBody.filter.offer_id = offerIds;
            if (productIds.length > 0) requestBody.filter.product_id = productIds;
            
            const response = await fetch('https://api-seller.ozon.ru/v5/product/info/prices', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Client-Id': credentials.clientId,
                    'Api-Key': credentials.apiKey
                },
                body: JSON.stringify(requestBody)
            });
            
            const data = await response.json();
            
            if (response.ok && data.items && data.items.length > 0) {
                const updatedItem = data.items[0];
                const currentPrice = updatedItem.price?.price || updatedItem.price?.marketing_seller_price || 0;
                const currentIndex = updatedItem.price_indexes?.color_index || 'WITHOUT_INDEX';
                
                // Обновляем текущую цену в отображении для динамики
                if (updatingPrices.has(itemId)) {
                    updatingPrices.set(itemId, { 
                        oldPrice: oldPrice, 
                        newPrice: expectedPrice,
                        currentPrice: currentPrice 
                    });
                }
                
                // Обновляем текущий индекс в отображении для динамики
                if (updatingIndexes.has(itemId)) {
                    updatingIndexes.set(itemId, {
                        oldIndex: updatingIndexes.get(itemId).oldIndex,
                        currentIndex: currentIndex
                    });
                    // Обновляем только конкретную карточку без полной перерисовки
                    updateProductCard(itemId);
                }
                
                // Проверяем, обновился ли индекс
                const indexChanged = currentIndex !== oldIndex;
                
                // Проверяем, обновилась ли цена (сравниваем со старой ценой)
                // Цена считается обновленной, если она изменилась от старой и близка к новой
                const priceChanged = Math.abs(currentPrice - oldPrice) > 1; // Цена изменилась от старой
                const priceMatches = Math.abs(currentPrice - expectedPrice) < 1; // Цена соответствует ожидаемой
                
                // Если индекс изменился, считаем обновление успешным
                if (indexChanged) {
                    updatingItems.delete(itemId);
                    updatingPrices.delete(itemId);
                    updatingIndexes.delete(itemId);
                    
                    // Обновляем данные товара
                    const index = allItems.findIndex(i => i.product_id === itemId);
                    if (index !== -1) {
                        allItems[index] = updatedItem;
                        // Пересчитываем значения
                        const priceIndex = parseFloat(document.getElementById('priceIndex').value) || 0.91;
                        const correctionIndex = parseFloat(document.getElementById('correctionIndex').value) || 0.91;
                        const correctionPercent = parseFloat(document.getElementById('correctionPercent').value) || 2;
                        calculateTruePrice(allItems[index], priceIndex);
                        try {
                            const result = calculateNewPrice(allItems[index], correctionIndex, correctionPercent);
                            if (!allItems[index].calculated) allItems[index].calculated = {};
                            allItems[index].calculated.newPrice = result.price;
                            allItems[index].calculated.calculationDetails = result.details;
                        } catch (e) {}
                    }
                    
                    renderResults();
                    showToast(`Индекс успешно обновлен для товара ${item.offer_id || item.product_id}`, 'success');
                    return true;
                }
                
                // Если цена обновилась, но индекс еще нет - продолжаем проверку индекса
                if (priceChanged && priceMatches) {
                    // Цена обновилась, но ждем обновления индекса
                    // Продолжаем проверку
                }
            }
            
            // Если не достигли максимального количества попыток, ждем перед следующей попыткой
            if (attempt < maxAttempts) {
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        } catch (error) {
            console.error('Ошибка при проверке обновления цены:', error);
        }
    }
    
    // Если не удалось проверить обновление за все попытки
    updatingItems.delete(itemId);
    updatingPrices.delete(itemId);
    updatingIndexes.delete(itemId);
    renderResults();
    showToast('Не удалось подтвердить обновление индекса. Проверьте вручную.', 'warning');
    return false;
}

// Применить корректировку цены
async function applyPriceCorrection(item, event) {
    if (!item || !item.calculated || !item.calculated.newPrice) {
        showToast('Не удалось рассчитать новую цену для этого товара', 'error');
        return;
    }
    
    // Находим актуальный товар в массиве allItems, если item устарел
    const actualItem = allItems.find(i => i.product_id === item.product_id) || item;
    
    if (!actualItem.calculated || !actualItem.calculated.newPrice) {
        showToast('Не удалось рассчитать новую цену для этого товара', 'error');
        return;
    }
    
    const itemId = actualItem.product_id;
    const expectedPrice = actualItem.calculated.newPrice;
    
    try {
        const result = await setNewPrice(actualItem, expectedPrice);
        
        if (result.result && result.result.length > 0) {
            const itemResult = result.result[0];
            if (itemResult.updated) {
                const oldPrice = actualItem.price?.price || actualItem.price?.marketing_seller_price || 0;
                
                // Сохраняем в историю перед обновлением
                savePriceHistory(actualItem.product_id, oldPrice, expectedPrice, actualItem.offer_id);
                
                showToast(`Запрос на обновление цены отправлен. Ожидание подтверждения...`, 'info');
                
                // Запускаем проверку обновления цены
                await checkPriceUpdate(actualItem, expectedPrice, oldPrice);
            } else if (itemResult.errors && itemResult.errors.length > 0) {
                const errors = itemResult.errors.map(e => e.message || e.code).join(', ');
                showToast(`Ошибка при обновлении цены: ${errors}`, 'error');
            }
        }
    } catch (error) {
        showToast('Ошибка при обновлении цены: ' + error.message, 'error');
    }
}

// Система уведомлений (Toast)
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    
    const colors = {
        success: { bg: 'bg-green-500', icon: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' },
        error: { bg: 'bg-red-500', icon: 'M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z' },
        warning: { bg: 'bg-yellow-500', icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' },
        info: { bg: 'bg-blue-500', icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z' }
    };
    
    const color = colors[type] || colors.info;
    
    toast.className = `${color.bg} text-white px-6 py-4 rounded-xl shadow-lg flex items-center gap-3 min-w-[300px] max-w-md slide-in`;
    toast.innerHTML = `
        <svg class="w-6 h-6 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${color.icon}"></path>
        </svg>
        <p class="flex-1 font-medium">${message}</p>
        <button onclick="this.parentElement.remove()" class="text-white/80 hover:text-white">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
            </svg>
        </button>
    `;
    
    container.appendChild(toast);
    
    // Автоматическое удаление через 5 секунд
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s';
        setTimeout(() => toast.remove(), 300);
    }, 5000);
}

// Обновить цену конкретного товара
async function refreshItemPrice(item) {
    const itemId = item.product_id;
    
    try {
        // Запрашиваем актуальные данные о цене товара
        const offerIds = item.offer_id ? [item.offer_id] : [];
        const productIds = [item.product_id];
        
        const requestBody = {
            filter: {
                visibility: 'ALL'
            },
            limit: 1
        };
        
        if (offerIds.length > 0) requestBody.filter.offer_id = offerIds;
        if (productIds.length > 0) requestBody.filter.product_id = productIds;
        
        const response = await fetch('https://api-seller.ozon.ru/v5/product/info/prices', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify(requestBody)
        });
        
        const data = await response.json();
        
        if (response.ok && data.items && data.items.length > 0) {
            const updatedItem = data.items[0];
            
            // Обновляем данные товара в массиве
            const index = allItems.findIndex(i => i.product_id === itemId);
            if (index !== -1) {
                allItems[index] = updatedItem;
                
                // Пересчитываем значения
                const priceIndex = parseFloat(document.getElementById('priceIndex').value) || 0.91;
                const correctionIndex = parseFloat(document.getElementById('correctionIndex').value) || 0.91;
                const correctionPercent = parseFloat(document.getElementById('correctionPercent').value) || 2;
                
                calculateTruePrice(allItems[index], priceIndex);
                try {
                    const newPrice = calculateNewPrice(allItems[index], correctionIndex, correctionPercent);
                    if (!allItems[index].calculated) allItems[index].calculated = {};
                    allItems[index].calculated.newPrice = newPrice;
                } catch (e) {
                    console.warn('Не удалось рассчитать новую цену:', e);
                }
                
                renderResults();
                showToast('Данные товара обновлены', 'success');
            }
        } else {
            showToast('Не удалось обновить данные товара', 'error');
        }
    } catch (error) {
        showToast('Ошибка при обновлении данных: ' + error.message, 'error');
    }
}

function updateStats() {
    // Используем отфильтрованные товары для статистики
    const itemsToShow = filteredItems.length > 0 ? filteredItems : allItems;
    
    document.getElementById('statTotal').textContent = totalItems.toLocaleString('ru-RU');
    document.getElementById('statLoaded').textContent = itemsToShow.length.toLocaleString('ru-RU');
    
    const prices = itemsToShow.map(i => i.price?.price || 0).filter(p => p > 0);
    const avgPrice = prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;
    document.getElementById('statAvgPrice').textContent = formatPrice(avgPrice);
    
    const greenCount = itemsToShow.filter(i => i.price_indexes?.color_index === 'GREEN').length;
    document.getElementById('statGreenIndex').textContent = greenCount;
}

function showDetails(item) {
    const modal = document.getElementById('productModal');
    const content = document.getElementById('modalContent');
    const title = document.getElementById('modalTitle');
    
    title.textContent = `Товар ${item.offer_id || item.product_id}`;
    
    const price = item.price || {};
    const indexes = item.price_indexes || {};
    const commissions = item.commissions || {};
    const marketing = item.marketing_actions || {};
    
    content.innerHTML = `
        <div class="grid md:grid-cols-2 gap-6">
            <!-- Price Info -->
            <div class="space-y-4">
                <h4 class="font-bold text-gray-800 flex items-center gap-2">
                    <svg class="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                    </svg>
                    Цены
                </h4>
                <div class="bg-gray-50 rounded-xl p-4 space-y-3">
                    <div class="flex justify-between"><span class="text-gray-600">Текущая цена</span><span class="font-bold">${formatPrice(price.price)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Цена до скидки</span><span class="font-medium">${formatPrice(price.old_price)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Мин. цена</span><span class="font-medium">${formatPrice(price.min_price)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Цена с акциями</span><span class="font-medium">${formatPrice(price.marketing_seller_price)}</span></div>
                    ${item.calculated && item.calculated.truePrice > 0 ? `
                        <div class="flex justify-between items-center pt-2 border-t border-gray-300">
                            <span class="text-gray-600 font-semibold">Цена с Ozon Картой</span>
                            <span class="font-bold text-blue-600 text-lg">${formatPrice(item.calculated.truePrice)}</span>
                        </div>
                    ` : ''}
                    <div class="flex justify-between"><span class="text-gray-600">Себестоимость</span><span class="font-medium">${formatPrice(price.net_price)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">НДС</span><span class="font-medium">${price.vat || 0}%</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Валюта</span><span class="font-medium">${price.currency_code || 'RUB'}</span></div>
                </div>
                ${item.calculated && item.calculated.truePrice > 0 ? `
                    <div class="mt-4 bg-blue-50 rounded-xl p-4 border border-blue-200">
                        <h5 class="font-semibold text-blue-800 mb-3 flex items-center gap-2">
                            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                            </svg>
                            Расшифровка расчета цены с Ozon Картой
                        </h5>
                        <div class="space-y-2 text-sm">
                            <div class="flex justify-between"><span class="text-gray-700">Цена товара:</span><span class="font-medium">${formatPrice(price.price)}</span></div>
                            <div class="flex justify-between"><span class="text-gray-700">Комиссия FBS (${commissions.sales_percent_fbs || 0}%):</span><span class="font-medium">${formatPrice(item.calculated.ozonReward)}</span></div>
                            <div class="flex justify-between"><span class="text-gray-700">Эквайринг:</span><span class="font-medium">${formatPrice(item.acquiring || 0)}</span></div>
                            <div class="flex justify-between"><span class="text-gray-700">FBS первая миля (мин/макс):</span><span class="font-medium">${formatPrice(commissions.fbs_first_mile_min_amount || 0)} / ${formatPrice(commissions.fbs_first_mile_max_amount || 0)}</span></div>
                            <div class="flex justify-between"><span class="text-gray-700">FBS магистраль (мин/макс):</span><span class="font-medium">${formatPrice(commissions.fbs_direct_flow_trans_min_amount || 0)} / ${formatPrice(commissions.fbs_direct_flow_trans_max_amount || 0)}</span></div>
                            <div class="flex justify-between"><span class="text-gray-700">FBO доставка:</span><span class="font-medium">${formatPrice(commissions.fbo_deliv_to_customer_amount || 0)}</span></div>
                            <div class="flex justify-between pt-2 border-t border-blue-200"><span class="text-gray-700 font-semibold">Мин. комиссия:</span><span class="font-bold">${formatPrice(item.calculated.minCommission)}</span></div>
                            <div class="flex justify-between"><span class="text-gray-700 font-semibold">Макс. комиссия:</span><span class="font-bold">${formatPrice(item.calculated.maxCommission)}</span></div>
                            <div class="flex justify-between pt-2 border-t border-blue-200"><span class="text-gray-700">Цена с акциями:</span><span class="font-medium">${formatPrice(price.marketing_seller_price)}</span></div>
                            <div class="flex justify-between"><span class="text-gray-700">Индекс:</span><span class="font-medium">${item.calculated.priceIndex}</span></div>
                            <div class="flex justify-between pt-2 border-t border-blue-300"><span class="text-blue-800 font-bold">Итоговая цена с Ozon Картой:</span><span class="text-blue-600 font-bold text-lg">${formatPrice(item.calculated.truePrice)}</span></div>
                        </div>
                    </div>
                ` : ''}
            </div>
            
            <!-- Commissions -->
            <div class="space-y-4">
                <h4 class="font-bold text-gray-800 flex items-center gap-2">
                    <svg class="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"></path>
                    </svg>
                    Комиссии
                </h4>
                <div class="bg-gray-50 rounded-xl p-4 space-y-3 text-sm">
                    <div class="font-semibold text-blue-600 mb-2">FBO</div>
                    <div class="flex justify-between"><span class="text-gray-600">Продажа</span><span>${commissions.sales_percent_fbo || 0}%</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Последняя миля</span><span>${formatPrice(commissions.fbo_deliv_to_customer_amount)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Магистраль (мин-макс)</span><span>${formatPrice(commissions.fbo_direct_flow_trans_min_amount)} - ${formatPrice(commissions.fbo_direct_flow_trans_max_amount)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Возврат</span><span>${formatPrice(commissions.fbo_return_flow_amount)}</span></div>
                    
                    <div class="font-semibold text-purple-600 mb-2 mt-4">FBS</div>
                    <div class="flex justify-between"><span class="text-gray-600">Продажа</span><span>${commissions.sales_percent_fbs || 0}%</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Последняя миля</span><span>${formatPrice(commissions.fbs_deliv_to_customer_amount)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Обработка (мин-макс)</span><span>${formatPrice(commissions.fbs_first_mile_min_amount)} - ${formatPrice(commissions.fbs_first_mile_max_amount)}</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">Возврат</span><span>${formatPrice(commissions.fbs_return_flow_amount)}</span></div>
                    
                    <div class="font-semibold text-gray-600 mb-2 mt-4">Другое</div>
                    <div class="flex justify-between"><span class="text-gray-600">Эквайринг</span><span>${item.acquiring || 0}%</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">rFBS</span><span>${commissions.sales_percent_rfbs || 0}%</span></div>
                    <div class="flex justify-between"><span class="text-gray-600">FBP</span><span>${commissions.sales_percent_fbp || 0}%</span></div>
                </div>
            </div>
            
            <!-- Price Index -->
            <div class="space-y-4">
                <h4 class="font-bold text-gray-800 flex items-center gap-2">
                    <svg class="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path>
                    </svg>
                    Индексы цен
                </h4>
                <div class="bg-gray-50 rounded-xl p-4 space-y-3">
                    <div class="flex justify-between items-center">
                        <span class="text-gray-600">Итоговый индекс</span>
                        <span class="${{
                            'SUPER': 'bg-purple-100 text-purple-700',
                            'GREEN': 'bg-green-100 text-green-700',
                            'YELLOW': 'bg-yellow-100 text-yellow-700',
                            'RED': 'bg-red-100 text-red-700'
                        }[indexes.color_index] || 'bg-gray-100 text-gray-700'} px-3 py-1 rounded-full text-sm font-medium">
                            ${{
                                'SUPER': 'Супервыгодный',
                                'GREEN': 'Выгодный',
                                'YELLOW': 'Умеренный',
                                'RED': 'Невыгодный'
                            }[indexes.color_index] || 'Без индекса'}
                        </span>
                    </div>
                    ${indexes.ozon_index_data ? `
                        <div class="text-sm text-gray-500 mt-2">
                            <p class="font-medium text-gray-700 mb-1">Цены на Ozon:</p>
                            <p>Мин: ${formatPrice(indexes.ozon_index_data?.min_price)}</p>
                            <p>Макс: ${formatPrice(indexes.ozon_index_data?.max_price)}</p>
                        </div>
                    ` : ''}
                    ${indexes.external_index_data ? `
                        <div class="text-sm text-gray-500 mt-2">
                            <p class="font-medium text-gray-700 mb-1">Цены у конкурентов:</p>
                            <p>Мин: ${formatPrice(indexes.external_index_data?.min_price)}</p>
                            <p>Макс: ${formatPrice(indexes.external_index_data?.max_price)}</p>
                        </div>
                    ` : ''}
                </div>
            </div>
            
            <!-- Marketing Actions -->
            <div class="space-y-4">
                <h4 class="font-bold text-gray-800 flex items-center gap-2">
                    <svg class="w-5 h-5 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"></path>
                    </svg>
                    Маркетинг
                </h4>
                <div class="bg-gray-50 rounded-xl p-4 space-y-3">
                    <div class="flex justify-between items-center">
                        <span class="text-gray-600">Акции Ozon доступны</span>
                        <span class="${marketing.ozon_actions_exist ? 'text-green-600' : 'text-gray-400'}">${marketing.ozon_actions_exist ? 'Да' : 'Нет'}</span>
                    </div>
                    <div class="flex justify-between items-center">
                        <span class="text-gray-600">Автоакции</span>
                        <span class="${price.auto_action_enabled ? 'text-green-600' : 'text-gray-400'}">${price.auto_action_enabled ? 'Включены' : 'Выключены'}</span>
                    </div>
                    <div class="flex justify-between items-center">
                        <span class="text-gray-600">Автодобавление в акции</span>
                        <span class="${price.auto_add_to_ozon_actions_list_enabled ? 'text-green-600' : 'text-gray-400'}">${price.auto_add_to_ozon_actions_list_enabled ? 'Включено' : 'Выключено'}</span>
                    </div>
                    ${marketing.current_period_from ? `
                        <div class="text-sm text-gray-500 mt-2">
                            <p>Период акций: ${new Date(marketing.current_period_from).toLocaleDateString('ru-RU')} - ${new Date(marketing.current_period_to).toLocaleDateString('ru-RU')}</p>
                        </div>
                    ` : ''}
                    ${marketing.actions?.length > 0 ? `
                        <div class="mt-3">
                            <p class="font-medium text-gray-700 mb-2">Активные акции:</p>
                            ${marketing.actions.map(a => `
                                <div class="bg-white rounded-lg p-2 mb-2 text-sm">
                                    <p class="font-medium">${a.title || 'Акция'}</p>
                                    <p class="text-gray-500">Скидка: ${a.value}%</p>
                                    <p class="text-gray-400 text-xs">${a.date_from} - ${a.date_to}</p>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
            </div>
        </div>
        
        <!-- Product Info -->
        <div class="mt-6 bg-blue-50 rounded-xl p-4">
            <h4 class="font-bold text-blue-800 mb-3">Информация о товаре</h4>
            <div class="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                    <p class="text-blue-600">Product ID</p>
                    <p class="font-mono font-medium">${item.product_id}</p>
                </div>
                <div>
                    <p class="text-blue-600">Артикул</p>
                    <p class="font-mono font-medium">${item.offer_id || '-'}</p>
                </div>
                <div>
                    <p class="text-blue-600">Объёмный вес</p>
                    <p class="font-medium">${item.volume_weight || 0} кг</p>
                </div>
                <div>
                    <p class="text-blue-600">Розн. цена</p>
                    <p class="font-medium">${formatPrice(price.retail_price)}</p>
                </div>
            </div>
        </div>
    `;
    
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

function closeModal() {
    document.getElementById('productModal').classList.add('hidden');
    document.body.style.overflow = '';
}

// Получить характеристики товара
async function getProductAttributes(productId) {
    try {
        const response = await fetch('https://api-seller.ozon.ru/v4/product/info/attributes', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify({
                filter: {
                    product_id: [productId.toString()],
                    visibility: 'ALL'
                },
                limit: 1
            })
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            let errorMessage = `Ошибка ${response.status}`;
            if (errorData.message) {
                errorMessage = errorData.message;
            }
            if (errorData.errors && errorData.errors.length > 0) {
                errorMessage = errorData.errors.map(e => e.message || e.code).join(', ');
            }
            throw new Error(errorMessage);
        }
        
        const data = await response.json();
        return data.result && data.result.length > 0 ? data.result[0] : null;
    } catch (error) {
        throw error;
    }
}

// Получить основную информацию о товаре
async function getProductInfo(productId) {
    try {
        const response = await fetch('https://api-seller.ozon.ru/v3/product/info/list', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify({
                product_id: [productId.toString()]
            })
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            let errorMessage = `Ошибка ${response.status}`;
            if (errorData.message) {
                errorMessage = errorData.message;
            }
            if (errorData.errors && errorData.errors.length > 0) {
                errorMessage = errorData.errors.map(e => e.message || e.code).join(', ');
            }
            throw new Error(errorMessage);
        }
        
        const data = await response.json();
        return data.items && data.items.length > 0 ? data.items[0] : null;
    } catch (error) {
        throw error;
    }
}

// Получить цену товара у конкурента
async function getCompetitorPrice(productId) {
    try {
        const response = await fetch('https://api-seller.ozon.ru/v1/pricing-strategy/product/info', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify({
                product_id: productId
            })
        });
        
        if (!response.ok) {
            const errorData = await response.json();
            let errorMessage = `Ошибка ${response.status}`;
            if (errorData.message) {
                errorMessage = errorData.message;
            }
            if (errorData.errors && errorData.errors.length > 0) {
                errorMessage = errorData.errors.map(e => e.message || e.code).join(', ');
            }
            throw new Error(errorMessage);
        }
        
        const data = await response.json();
        return data.result || null;
    } catch (error) {
        throw error;
    }
}

// Получить описание товара
async function getProductDescription(productId, offerId) {
    try {
        const requestBody = {};
        
        // Используем product_id если есть, иначе offer_id
        if (productId) {
            requestBody.product_id = productId;
        } else if (offerId) {
            requestBody.offer_id = offerId;
        } else {
            return null;
        }
        
        const response = await fetch('https://api-seller.ozon.ru/v1/product/info/description', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify(requestBody)
        });
        
        if (!response.ok) {
            // Если не удалось получить описание, возвращаем null (не критично)
            return null;
        }
        
        const data = await response.json();
        return data.result || null;
    } catch (error) {
        // В случае ошибки возвращаем null (не критично)
        return null;
    }
}

// Получить названия характеристик категории
async function getCategoryAttributes(descriptionCategoryId, typeId) {
    try {
        if (!descriptionCategoryId || !typeId) {
            return null;
        }
        
        const response = await fetch('https://api-seller.ozon.ru/v1/description-category/attribute', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': credentials.clientId,
                'Api-Key': credentials.apiKey
            },
            body: JSON.stringify({
                description_category_id: descriptionCategoryId,
                type_id: typeId,
                language: 'RU'
            })
        });
        
        if (!response.ok) {
            // Если не удалось получить названия, возвращаем null (будем использовать ID)
            return null;
        }
        
        const data = await response.json();
        if (data.result && Array.isArray(data.result)) {
            // Создаем маппинг ID -> название
            const attributeMap = {};
            const complexAttributeMap = {};
            
            data.result.forEach(attr => {
                if (attr.id && attr.name) {
                    attributeMap[attr.id] = attr.name;
                }
                // Если у атрибута есть complex_id, это вложенная характеристика
                if (attr.attribute_complex_id && attr.name) {
                    complexAttributeMap[attr.attribute_complex_id] = attr.name;
                }
            });
            
            return {
                attributes: attributeMap,
                complexAttributes: complexAttributeMap
            };
        }
        
        return null;
    } catch (error) {
        // В случае ошибки возвращаем null (будем использовать ID)
        return null;
    }
}

// Показать характеристики товара
async function showProductAttributes(productId) {
    const modal = document.getElementById('productAttributesModal');
    const content = document.getElementById('productAttributesContent');
    const productInfo = document.getElementById('attributesProductInfo');
    
    if (!modal || !content || !productInfo) {
        showToast('Модальное окно характеристик не найдено', 'error');
        return;
    }
    
    // Находим товар для отображения информации
    const item = allItems.find(i => i.product_id === productId);
    if (item) {
        productInfo.textContent = `${item.offer_id || 'Без артикула'} (ID: ${productId})`;
    } else {
        productInfo.textContent = `ID: ${productId}`;
    }
    
    // Показываем модальное окно с загрузкой
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    
    content.innerHTML = `
        <div class="text-center text-gray-400 py-12">
            <svg class="w-16 h-16 mx-auto mb-4 opacity-50 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
            </svg>
            <p class="text-lg font-medium">Загрузка характеристик...</p>
        </div>
    `;
    
    try {
        // Сначала получаем основную информацию, чтобы узнать offer_id для запроса описания
        const productInfo = await getProductInfo(productId).catch(() => null);
        
        // Параллельно запрашиваем характеристики и описание
        const [attributesData, productDescription] = await Promise.all([
            getProductAttributes(productId),
            getProductDescription(productId, productInfo?.offer_id).catch(() => null) // Если не удалось получить, продолжаем без этой информации
        ]);
        
        if (!attributesData) {
            content.innerHTML = `
                <div class="text-center text-gray-400 py-12">
                    <svg class="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                    </svg>
                    <p class="text-lg font-medium">Характеристики не найдены</p>
                    <p class="text-sm mt-2">Не удалось получить данные о характеристиках товара</p>
                </div>
            `;
            return;
        }
        
        // Получаем названия характеристик
        let attributeNamesMap = null;
        const categoryId = attributesData.description_category_id || (productInfo && productInfo.description_category_id);
        const typeId = attributesData.type_id || (productInfo && productInfo.type_id);
        
        if (categoryId && typeId) {
            try {
                attributeNamesMap = await getCategoryAttributes(categoryId, typeId);
            } catch (error) {
                // Если не удалось получить названия, продолжаем с ID
                console.warn('Не удалось получить названия характеристик:', error);
            }
        }
        
        // Формируем содержимое с характеристиками
        let attributesHtml = '';
        
        // Основная информация о товаре из /v3/product/info/list
        if (productInfo) {
            attributesHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
                        <svg class="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                        </svg>
                        Основная информация о товаре
                    </h4>
                    <div class="bg-blue-50 rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                        ${productInfo.name ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Название:</span>
                                <p class="text-gray-800 mt-1">${escapeHtml(productInfo.name)}</p>
                            </div>
                        ` : ''}
                        ${productInfo.offer_id ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Артикул:</span>
                                <p class="text-gray-800 mt-1">${escapeHtml(productInfo.offer_id)}</p>
                            </div>
                        ` : ''}
                        ${productInfo.sku ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">SKU:</span>
                                <p class="text-gray-800 mt-1">${productInfo.sku}</p>
                            </div>
                        ` : ''}
                        ${productInfo.price ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Цена:</span>
                                <p class="text-gray-800 mt-1 font-semibold">${formatPrice(parseFloat(productInfo.price))} ${productInfo.currency_code || '₽'}</p>
                            </div>
                        ` : ''}
                        ${productInfo.old_price ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Цена до скидки:</span>
                                <p class="text-gray-800 mt-1 line-through">${formatPrice(parseFloat(productInfo.old_price))} ${productInfo.currency_code || '₽'}</p>
                            </div>
                        ` : ''}
                        ${productInfo.min_price ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Мин. цена:</span>
                                <p class="text-gray-800 mt-1">${formatPrice(parseFloat(productInfo.min_price))} ${productInfo.currency_code || '₽'}</p>
                            </div>
                        ` : ''}
                        ${productInfo.vat ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">НДС:</span>
                                <p class="text-gray-800 mt-1">${escapeHtml(productInfo.vat)}</p>
                            </div>
                        ` : ''}
                        ${productInfo.is_archived !== undefined ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Архивирован:</span>
                                <p class="text-gray-800 mt-1">
                                    <span class="px-2 py-1 rounded ${productInfo.is_archived ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}">
                                        ${productInfo.is_archived ? 'Да' : 'Нет'}
                                    </span>
                                    ${productInfo.is_autoarchived ? ' (автоматически)' : ''}
                                </p>
                            </div>
                        ` : ''}
                        ${productInfo.is_discounted !== undefined ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Уценённый:</span>
                                <p class="text-gray-800 mt-1">
                                    <span class="px-2 py-1 rounded ${productInfo.is_discounted ? 'bg-orange-100 text-orange-800' : 'bg-gray-100 text-gray-800'}">
                                        ${productInfo.is_discounted ? 'Да' : 'Нет'}
                                    </span>
                                </p>
                            </div>
                        ` : ''}
                        ${productInfo.is_kgt !== undefined ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Крупногабаритный:</span>
                                <p class="text-gray-800 mt-1">
                                    <span class="px-2 py-1 rounded ${productInfo.is_kgt ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800'}">
                                        ${productInfo.is_kgt ? 'Да' : 'Нет'}
                                    </span>
                                </p>
                            </div>
                        ` : ''}
                        ${productInfo.is_super !== undefined ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Супер-товар:</span>
                                <p class="text-gray-800 mt-1">
                                    <span class="px-2 py-1 rounded ${productInfo.is_super ? 'bg-purple-100 text-purple-800' : 'bg-gray-100 text-gray-800'}">
                                        ${productInfo.is_super ? 'Да' : 'Нет'}
                                    </span>
                                </p>
                            </div>
                        ` : ''}
                        ${productInfo.created_at ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Дата создания:</span>
                                <p class="text-gray-800 mt-1">${new Date(productInfo.created_at).toLocaleString('ru-RU')}</p>
                            </div>
                        ` : ''}
                        ${productInfo.updated_at ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Дата обновления:</span>
                                <p class="text-gray-800 mt-1">${new Date(productInfo.updated_at).toLocaleString('ru-RU')}</p>
                            </div>
                        ` : ''}
                        ${productInfo.volume_weight ? `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">Объёмный вес:</span>
                                <p class="text-gray-800 mt-1">${productInfo.volume_weight} кг</p>
                            </div>
                        ` : ''}
                    </div>
                </div>
            `;
        }
        
        // Название товара из характеристик (если не было в основной информации)
        if (attributesData.name && (!productInfo || !productInfo.name)) {
            attributesHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3">Название товара</h4>
                    <p class="text-gray-700 bg-gray-50 rounded-lg p-4">${escapeHtml(attributesData.name)}</p>
                </div>
            `;
        }
        
        // Описание товара
        const descriptionText = productDescription?.description || attributesData.description;
        if (descriptionText) {
            attributesHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
                        <svg class="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                        </svg>
                        Описание товара
                    </h4>
                    <div class="text-gray-700 bg-gray-50 rounded-lg p-4 whitespace-pre-wrap max-h-96 overflow-y-auto">${escapeHtml(descriptionText)}</div>
                </div>
            `;
        }
        
        // Характеристики
        if (attributesData.attributes && attributesData.attributes.length > 0) {
            attributesHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3">Характеристики</h4>
                    <div class="bg-gray-50 rounded-lg p-4 space-y-3">
                        ${attributesData.attributes.map(attr => {
                            const values = attr.values && attr.values.length > 0 
                                ? attr.values.map(v => {
                                    const val = v.value || v.dictionary_value_name || v.value_id || '';
                                    return val;
                                }).filter(Boolean).join(', ')
                                : 'Не указано';
                            
                            // Получаем название характеристики из маппинга или используем ID
                            let attrName;
                            // Сначала пробуем найти в маппинге
                            if (attr.id && attributeNamesMap && attributeNamesMap.attributes) {
                                attrName = attributeNamesMap.attributes[attr.id];
                            }
                            // Если не нашли в маппинге, используем имя из данных или ID
                            if (!attrName) {
                                attrName = attr.name || attr.attribute_name || `ID: ${attr.id}`;
                            }
                            
                            return `
                                <div class="flex flex-col sm:flex-row sm:items-center gap-2 pb-3 border-b border-gray-200 last:border-0 last:pb-0">
                                    <div class="font-semibold text-gray-700 min-w-[200px]">${escapeHtml(attrName)}</div>
                                    <div class="text-gray-600 flex-1">${escapeHtml(values)}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }
        
        // Вложенные характеристики
        if (attributesData.complex_attributes && attributesData.complex_attributes.length > 0) {
            attributesHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3">Вложенные характеристики</h4>
                    <div class="bg-gray-50 rounded-lg p-4 space-y-4">
                        ${attributesData.complex_attributes.map(complexAttr => {
                            const attrValues = complexAttr.values && complexAttr.values.length > 0
                                ? complexAttr.values.map(v => {
                                    const val = v.value || v.dictionary_value_name || v.value_id || '';
                                    return val;
                                }).filter(Boolean).join(', ')
                                : 'Не указано';
                            
                            // Получаем название вложенной характеристики из маппинга или используем ID
                            let attrName;
                            // Сначала пробуем найти по complex_id
                            if (complexAttr.complex_id && attributeNamesMap && attributeNamesMap.complexAttributes) {
                                attrName = attributeNamesMap.complexAttributes[complexAttr.complex_id];
                            }
                            // Если не нашли, пробуем по обычному ID
                            if (!attrName && complexAttr.id && attributeNamesMap && attributeNamesMap.attributes) {
                                attrName = attributeNamesMap.attributes[complexAttr.id];
                            }
                            // Если все еще не нашли, используем имя из данных или ID
                            if (!attrName) {
                                attrName = complexAttr.name || complexAttr.attribute_name || `ID: ${complexAttr.id || complexAttr.complex_id || 'неизвестно'}`;
                            }
                            
                            return `
                                <div class="border-l-4 border-green-500 pl-4">
                                    <div class="font-semibold text-gray-700 mb-2">${escapeHtml(attrName)}</div>
                                    <div class="text-gray-600">${escapeHtml(attrValues)}</div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }
        
        // Изображения
        if (attributesData.images && attributesData.images.length > 0) {
            attributesHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3">Изображения (${attributesData.images.length})</h4>
                    <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
                        ${attributesData.images.map((img, idx) => `
                            <div class="relative group">
                                <img src="${escapeHtml(img)}" alt="Изображение ${idx + 1}" 
                                     class="w-full h-32 object-cover rounded-lg border-2 border-gray-200 cursor-pointer hover:border-blue-500 transition"
                                     onclick="window.open('${escapeHtml(img)}', '_blank')"
                                     onerror="this.src='data:image/svg+xml,%3Csvg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'100\\' height=\\'100\\'%3E%3Crect fill=\\'%23ddd\\' width=\\'100\\' height=\\'100\\'/%3E%3Ctext x=\\'50%25\\' y=\\'50%25\\' text-anchor=\\'middle\\' dy=\\'.3em\\' fill=\\'%23999\\'%3EНет изображения%3C/text%3E%3C/svg%3E'">
                                <div class="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 transition rounded-lg flex items-center justify-center">
                                    <svg class="w-8 h-8 text-white opacity-0 group-hover:opacity-100 transition" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"></path>
                                    </svg>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
        
        // Дополнительная информация
        const additionalInfo = [];
        if (attributesData.sku) additionalInfo.push({ label: 'SKU', value: attributesData.sku });
        if (attributesData.offer_id) additionalInfo.push({ label: 'Артикул', value: attributesData.offer_id });
        if (attributesData.barcode) additionalInfo.push({ label: 'Штрихкод', value: attributesData.barcode });
        if (attributesData.barcodes && attributesData.barcodes.length > 0) {
            additionalInfo.push({ label: 'Все штрихкоды', value: attributesData.barcodes.join(', ') });
        }
        if (attributesData.weight) {
            const weightUnit = attributesData.weight_unit || 'г';
            additionalInfo.push({ label: 'Вес', value: `${attributesData.weight} ${weightUnit}` });
        }
        if (attributesData.width || attributesData.height || attributesData.depth) {
            const unit = attributesData.dimension_unit || 'мм';
            const dimensions = [];
            if (attributesData.width) dimensions.push(`Ш: ${attributesData.width} ${unit}`);
            if (attributesData.height) dimensions.push(`В: ${attributesData.height} ${unit}`);
            if (attributesData.depth) dimensions.push(`Г: ${attributesData.depth} ${unit}`);
            if (dimensions.length > 0) {
                additionalInfo.push({ label: 'Габариты', value: dimensions.join(', ') });
            }
        }
        if (attributesData.color_image) {
            additionalInfo.push({ label: 'Цвет', value: attributesData.color_image });
        }
        if (attributesData.type_id) {
            additionalInfo.push({ label: 'ID типа товара', value: attributesData.type_id });
        }
        if (attributesData.description_category_id) {
            additionalInfo.push({ label: 'ID категории описания', value: attributesData.description_category_id });
        }
        
        if (additionalInfo.length > 0) {
            attributesHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3">Дополнительная информация</h4>
                    <div class="bg-gray-50 rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                        ${additionalInfo.map(info => `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">${escapeHtml(info.label)}:</span>
                                <span class="text-gray-800 ml-2">${escapeHtml(String(info.value))}</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
        
        if (attributesHtml === '') {
            attributesHtml = `
                <div class="text-center text-gray-400 py-12">
                    <svg class="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                    </svg>
                    <p class="text-lg font-medium">Нет данных о характеристиках</p>
                </div>
            `;
        }
        
        content.innerHTML = attributesHtml;
        
    } catch (error) {
        content.innerHTML = `
            <div class="text-center text-red-400 py-12">
                <svg class="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
                <p class="text-lg font-medium text-red-600">Ошибка загрузки характеристик</p>
                <p class="text-sm text-gray-500 mt-2">${escapeHtml(error.message)}</p>
            </div>
        `;
    }
}

// Закрыть модальное окно характеристик
function closeProductAttributesModal() {
    const modal = document.getElementById('productAttributesModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = '';
    }
}

// Показать цену у конкурента
async function showCompetitorPrice(productId) {
    const modal = document.getElementById('competitorPriceModal');
    const content = document.getElementById('competitorPriceContent');
    const productInfo = document.getElementById('competitorProductInfo');
    
    if (!modal || !content || !productInfo) {
        showToast('Модальное окно цены конкурента не найдено', 'error');
        return;
    }
    
    // Находим товар для отображения информации
    const item = allItems.find(i => i.product_id === productId);
    if (item) {
        productInfo.textContent = `${item.offer_id || 'Без артикула'} (ID: ${productId})`;
    } else {
        productInfo.textContent = `ID: ${productId}`;
    }
    
    // Показываем модальное окно с загрузкой
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    
    content.innerHTML = `
        <div class="text-center text-gray-400 py-12">
            <svg class="w-16 h-16 mx-auto mb-4 opacity-50 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
            </svg>
            <p class="text-lg font-medium">Загрузка данных...</p>
        </div>
    `;
    
    try {
        const competitorData = await getCompetitorPrice(productId);
        
        if (!competitorData) {
            content.innerHTML = `
                <div class="text-center text-gray-400 py-12">
                    <svg class="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                    <p class="text-lg font-medium">Данные не найдены</p>
                    <p class="text-sm mt-2">Товар не участвует в стратегии ценообразования</p>
                </div>
            `;
            return;
        }
        
        // Формируем содержимое с данными о цене у конкурента
        let competitorHtml = '';
        
        // Статус участия в стратегии
        competitorHtml += `
            <div class="mb-6">
                <div class="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                    <span class="text-sm font-semibold text-gray-600">Участие в стратегии:</span>
                    <span class="px-3 py-1 rounded-full ${competitorData.is_enabled ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}">
                        ${competitorData.is_enabled ? 'Активна' : 'Неактивна'}
                    </span>
                </div>
            </div>
        `;
        
        // Цена по стратегии
        if (competitorData.strategy_product_price !== undefined && competitorData.strategy_product_price !== null) {
            competitorHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
                        <svg class="w-5 h-5 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                        </svg>
                        Цена по стратегии
                    </h4>
                    <div class="bg-orange-50 rounded-lg p-6 text-center">
                        <p class="text-3xl font-bold text-orange-600">${formatPrice(competitorData.strategy_product_price)} ₽</p>
                    </div>
                </div>
            `;
        }
        
        // Дополнительная информация
        const additionalInfo = [];
        if (competitorData.strategy_id) {
            additionalInfo.push({ label: 'ID стратегии', value: competitorData.strategy_id });
        }
        if (competitorData.price_downloaded_at) {
            const date = new Date(competitorData.price_downloaded_at);
            additionalInfo.push({ label: 'Дата установки цены', value: date.toLocaleString('ru-RU') });
        }
        if (competitorData.strategy_competitor_id) {
            additionalInfo.push({ label: 'ID конкурента', value: competitorData.strategy_competitor_id });
        }
        
        if (additionalInfo.length > 0) {
            competitorHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3">Информация о стратегии</h4>
                    <div class="bg-gray-50 rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                        ${additionalInfo.map(info => `
                            <div>
                                <span class="text-sm font-semibold text-gray-600">${escapeHtml(info.label)}:</span>
                                <p class="text-gray-800 mt-1">${escapeHtml(String(info.value))}</p>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }
        
        // Ссылка на товар конкурента
        if (competitorData.strategy_competitor_product_url) {
            competitorHtml += `
                <div class="mb-6">
                    <h4 class="text-lg font-bold text-gray-800 mb-3 flex items-center gap-2">
                        <svg class="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"></path>
                        </svg>
                        Ссылка на товар конкурента
                    </h4>
                    <div class="bg-blue-50 rounded-lg p-4">
                        <a href="${escapeHtml(competitorData.strategy_competitor_product_url)}" 
                           target="_blank" 
                           rel="noopener noreferrer"
                           class="text-blue-600 hover:text-blue-800 underline break-all flex items-center gap-2">
                            <svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"></path>
                            </svg>
                            ${escapeHtml(competitorData.strategy_competitor_product_url)}
                        </a>
                    </div>
                </div>
            `;
        }
        
        if (competitorHtml === '') {
            competitorHtml = `
                <div class="text-center text-gray-400 py-12">
                    <svg class="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                    <p class="text-lg font-medium">Нет данных о цене у конкурента</p>
                </div>
            `;
        }
        
        content.innerHTML = competitorHtml;
        
    } catch (error) {
        content.innerHTML = `
            <div class="text-center text-red-400 py-12">
                <svg class="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
                <p class="text-lg font-medium text-red-600">Ошибка загрузки данных</p>
                <p class="text-sm text-gray-500 mt-2">${escapeHtml(error.message)}</p>
            </div>
        `;
    }
}

// Закрыть модальное окно цены конкурента
function closeCompetitorPriceModal() {
    const modal = document.getElementById('competitorPriceModal');
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = '';
    }
}

// Вспомогательная функция для экранирования HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Показать историю изменений цен товара
function showPriceHistory(productId) {
    const modal = document.getElementById('priceHistoryModal');
    const content = document.getElementById('priceHistoryContent');
    const productInfo = document.getElementById('historyProductInfo');
    
    const item = allItems.find(i => i.product_id === productId);
    const history = getPriceHistory(productId);
    
    if (!item) {
        showToast('Товар не найден', 'error');
        return;
    }
    
    // Обновляем информацию о товаре
    productInfo.textContent = `${item.offer_id || 'Без артикула'} (ID: ${productId})`;
    
    // Формируем содержимое истории
    if (history.length === 0) {
        content.innerHTML = `
            <div class="text-center text-gray-400 py-12">
                <svg class="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
                <p class="text-lg font-medium">История изменений отсутствует</p>
                <p class="text-sm mt-2">История будет создана после первого обновления цены</p>
            </div>
        `;
    } else {
        const currentPrice = item.price?.price || item.price?.marketing_seller_price || 0;
        
        content.innerHTML = `
            <div class="space-y-3">
                ${history.map((entry, index) => {
                    const date = new Date(entry.timestamp);
                    const dateStr = date.toLocaleString('ru-RU', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                    const priceDiff = entry.newPrice - entry.oldPrice;
                    const priceDiffPercent = entry.oldPrice > 0 ? Math.round((priceDiff / entry.oldPrice) * 100) : 0;
                    const isCurrent = index === 0 && Math.abs(currentPrice - entry.newPrice) < 1;
                    
                    return `
                        <div class="bg-gray-50 rounded-xl p-4 border-2 ${isCurrent ? 'border-green-500' : 'border-gray-200'}">
                            <div class="flex items-start justify-between mb-3">
                                <div class="flex-1">
                                    <div class="flex items-center gap-2 mb-1">
                                        <span class="text-xs font-semibold text-gray-500">${dateStr}</span>
                                        ${isCurrent ? `
                                            <span class="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">Текущая цена</span>
                                        ` : ''}
                                    </div>
                                    <div class="flex items-baseline gap-3 mt-2">
                                        <div class="flex items-center gap-2">
                                            <span class="text-sm text-gray-600">Было:</span>
                                            <span class="text-lg font-semibold text-gray-700 line-through">${formatPrice(entry.oldPrice)}</span>
                                        </div>
                                        <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"></path>
                                        </svg>
                                        <div class="flex items-center gap-2">
                                            <span class="text-sm text-gray-600">Стало:</span>
                                            <span class="text-xl font-bold ${priceDiff >= 0 ? 'text-green-600' : 'text-red-600'}">${formatPrice(entry.newPrice)}</span>
                                        </div>
                                    </div>
                                    ${priceDiff !== 0 ? `
                                        <div class="mt-2 flex items-center gap-2">
                                            <span class="text-xs ${priceDiff >= 0 ? 'text-green-600' : 'text-red-600'} font-medium">
                                                ${priceDiff >= 0 ? '+' : ''}${formatPrice(priceDiff)} (${priceDiffPercent >= 0 ? '+' : ''}${priceDiffPercent}%)
                                            </span>
                                        </div>
                                    ` : ''}
                                </div>
                                ${!isCurrent ? `
                                    <button onclick='rollbackPrice(${productId}, ${entry.newPrice})' 
                                        class="ml-4 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-semibold text-xs transition flex items-center gap-1"
                                        title="Откатить к этой цене">
                                        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6"></path>
                                        </svg>
                                        Откатить
                                    </button>
                                ` : ''}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }
    
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

// Закрыть модальное окно истории
function closePriceHistoryModal() {
    const modal = document.getElementById('priceHistoryModal');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
}

// Показать модальное окно подтверждения отката цены
function showRollbackModal(productId, targetPrice) {
    // Закрываем окно истории, если оно открыто
    closePriceHistoryModal();
    
    const modal = document.getElementById('confirmRollbackModal');
    const productNameEl = document.getElementById('rollbackProductName');
    const currentPriceEl = document.getElementById('rollbackCurrentPrice');
    const targetPriceEl = document.getElementById('rollbackTargetPrice');
    
    const item = allItems.find(i => i.product_id === productId);
    if (!item) {
        showToast('Товар не найден', 'error');
        return;
    }
    
    const currentPrice = item.price?.price || item.price?.marketing_seller_price || 0;
    
    // Сохраняем данные для подтверждения
    modal.dataset.productId = productId;
    modal.dataset.targetPrice = targetPrice;
    
    // Заполняем данные в модальном окне
    productNameEl.textContent = item.offer_id || `ID: ${productId}`;
    currentPriceEl.textContent = formatPrice(currentPrice);
    targetPriceEl.textContent = formatPrice(targetPrice);
    
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

// Закрыть модальное окно подтверждения отката
function closeRollbackModal() {
    const modal = document.getElementById('confirmRollbackModal');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
    delete modal.dataset.productId;
    delete modal.dataset.targetPrice;
}

// Подтвердить откат цены
async function confirmRollbackPrice() {
    const modal = document.getElementById('confirmRollbackModal');
    const productId = parseInt(modal.dataset.productId);
    const targetPrice = parseFloat(modal.dataset.targetPrice);
    
    if (!productId || !targetPrice) {
        showToast('Ошибка: не указаны параметры отката', 'error');
        closeRollbackModal();
        return;
    }
    
    closeRollbackModal();
    
    const item = allItems.find(i => i.product_id === productId);
    if (!item) {
        showToast('Товар не найден', 'error');
        return;
    }
    
    const currentPrice = item.price?.price || item.price?.marketing_seller_price || 0;
    
    try {
        // Сохраняем в историю перед откатом
        savePriceHistory(productId, currentPrice, targetPrice, item.offer_id);
        
        const result = await setNewPrice(item, targetPrice);
        
        if (result.result && result.result.length > 0) {
            const itemResult = result.result[0];
            if (itemResult.updated) {
                showToast('Запрос на откат цены отправлен. Ожидание подтверждения...', 'info');
                
                // Запускаем проверку обновления цены
                await checkPriceUpdate(item, targetPrice, currentPrice);
                
                // Обновляем историю
                showPriceHistory(productId);
            } else if (itemResult.errors && itemResult.errors.length > 0) {
                const errors = itemResult.errors.map(e => e.message || e.code).join(', ');
                showToast(`Ошибка при откате цены: ${errors}`, 'error');
            }
        }
    } catch (error) {
        showToast('Ошибка при откате цены: ' + error.message, 'error');
    }
}

// Откатить цену к предыдущему значению
function rollbackPrice(productId, targetPrice) {
    showRollbackModal(productId, targetPrice);
}

function clearResults() {
    allItems = [];
    filteredItems = [];
    currentCursor = '';
    totalItems = 0;
    selectedItems.clear();
    document.getElementById('resultsGrid').innerHTML = '';
    document.getElementById('statsBar').classList.add('hidden');
    document.getElementById('filtersBar').classList.add('hidden');
    document.getElementById('loadMoreBtn').classList.add('hidden');
    document.getElementById('errorState').classList.add('hidden');
    document.getElementById('emptyState').classList.add('hidden');
    clearFilters();
    updateBulkActionsPanel();
}

// Close modal on escape or backdrop click
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeModal();
        closeConfirmModal();
        closeProductAttributesModal();
        closeCompetitorPriceModal();
    }
});

document.getElementById('productModal').addEventListener('click', (e) => {
    if (e.target.id === 'productModal') closeModal();
});

document.getElementById('confirmPriceModal').addEventListener('click', (e) => { 
    if (e.target.id === 'confirmPriceModal') closeConfirmModal();
});

document.getElementById('productAttributesModal').addEventListener('click', (e) => {
    if (e.target.id === 'productAttributesModal') closeProductAttributesModal();
});

