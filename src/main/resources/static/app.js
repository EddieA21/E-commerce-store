const state = {
    products: [],
    cart: null,
    cartId: localStorage.getItem('morrowCartId'),
    token: sessionStorage.getItem('morrowAccessToken'),
    user: null,
    category: 'all',
    search: ''
};

const elements = {
    grid: document.querySelector('#product-grid'),
    filters: document.querySelector('#category-filters'),
    search: document.querySelector('#product-search'),
    cartCount: document.querySelector('#cart-count'),
    cartDrawer: document.querySelector('#cart-drawer'),
    cartItems: document.querySelector('#cart-items'),
    cartSubtotal: document.querySelector('#cart-subtotal'),
    drawerScrim: document.querySelector('#drawer-scrim'),
    accountDialog: document.querySelector('#account-dialog'),
    authMessage: document.querySelector('#auth-message'),
    toast: document.querySelector('#toast')
};

class ApiError extends Error {
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}

async function api(path, options = {}) {
    const { authRetried = false, ...requestOptions } = options;
    const headers = { Accept: 'application/json', ...requestOptions.headers };
    if (requestOptions.body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.token) headers.Authorization = `Bearer ${state.token}`;

    const response = await fetch(path, {
        ...requestOptions,
        headers,
        credentials: 'include',
        body: requestOptions.body === undefined ? undefined : JSON.stringify(requestOptions.body)
    });

    if (response.status === 401 && state.token && !authRetried && path !== '/auth/login' && path !== '/auth/refresh') {
        try {
            const refreshResponse = await fetch('/auth/refresh', {
                method: 'POST',
                headers: { Accept: 'application/json' },
                credentials: 'include'
            });
            if (refreshResponse.ok) {
                const refreshed = await refreshResponse.json();
                state.token = refreshed.token;
                sessionStorage.setItem('morrowAccessToken', state.token);
                return api(path, { ...requestOptions, authRetried: true });
            }
        } catch {
            // The caller handles the original unauthorized response.
        }
        state.token = null;
        state.user = null;
        sessionStorage.removeItem('morrowAccessToken');
    }

    if (response.status === 204) return null;

    const text = await response.text();
    let result = null;
    if (text) {
        try {
            result = JSON.parse(text);
        } catch {
            result = text;
        }
    }

    if (!response.ok) {
        const message = typeof result === 'string'
            ? result
            : result?.error || Object.values(result || {}).find(value => typeof value === 'string') || 'That request did not go through.';
        throw new ApiError(message, response.status);
    }
    return result;
}

function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function money(value) {
    return new Intl.NumberFormat('en-GH', {
        style: 'currency',
        currency: 'GHS',
        minimumFractionDigits: 2
    }).format(Number(value || 0));
}

function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add('is-visible');
    window.clearTimeout(showToast.timeoutId);
    showToast.timeoutId = window.setTimeout(() => elements.toast.classList.remove('is-visible'), 2800);
}

function renderProducts() {
    const filtered = state.products.filter(product => {
        const categoryMatches = state.category === 'all' || product.categoryName === state.category;
        const searchText = `${product.name || ''} ${product.categoryName || ''} ${product.description || ''}`.toLowerCase();
        return categoryMatches && searchText.includes(state.search.toLowerCase());
    });

    elements.grid.setAttribute('aria-busy', 'false');
    if (!state.products.length) {
        elements.grid.innerHTML = `
            <div class="empty-state">
                <span aria-hidden="true">✳</span>
                <h3>The shelves are still being set.</h3>
                <p>Add a category and a few products to your catalog, then refresh this page.</p>
            </div>`;
        return;
    }

    if (!filtered.length) {
        elements.grid.innerHTML = `
            <div class="empty-state">
                <h3>Nothing in this little corner just yet.</h3>
                <p>Try another category or search for something else.</p>
            </div>`;
        return;
    }

    elements.grid.innerHTML = filtered.map(product => {
        const category = product.categoryName || 'Everyday things';
        const description = product.description || category;
        const imageUrl = product.imageUrl?.trim();
        return `
            <article class="product-card">
                <div class="product-art">
                    ${imageUrl ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(product.name)}" loading="lazy">` : ''}
                    <div class="product-image-placeholder" ${imageUrl ? 'hidden' : ''} aria-hidden="true">✳</div>
                    <span class="product-category">${escapeHtml(category)}</span>
                    <button class="quick-add" type="button" data-add-product="${Number(product.id)}" aria-label="Add ${escapeHtml(product.name)} to bag">
                        <span>Add to bag</span><span aria-hidden="true">+</span>
                    </button>
                </div>
                <div class="product-info">
                    <div><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(description)}</p></div>
                    <span class="product-price">${money(product.price)}</span>
                </div>
            </article>`;
    }).join('');

    elements.grid.querySelectorAll('.product-art img').forEach(image => {
        image.addEventListener('error', () => {
            image.hidden = true;
            image.nextElementSibling.hidden = false;
        }, { once: true });
    });
}

function renderFilters() {
    const categories = [...new Set(state.products.map(product => product.categoryName).filter(Boolean))];
    const chips = [{ name: 'Everything', value: 'all' }, ...categories.map(name => ({ name, value: name }))];
    elements.filters.innerHTML = chips.map(chip => `
        <button class="filter-chip ${state.category === chip.value ? 'is-active' : ''}" type="button" data-category="${escapeHtml(chip.value)}">
            ${escapeHtml(chip.name)}
        </button>`).join('');
}

function updateCartBadge() {
    const count = (state.cart?.cartItems || []).reduce((total, item) => total + Number(item.quantity || 0), 0);
    elements.cartCount.textContent = count;
}

function renderCart() {
    const cartItems = state.cart?.cartItems || [];
    elements.cartSubtotal.textContent = money(state.cart?.totalPrice);
    updateCartBadge();

    if (!cartItems.length) {
        elements.cartItems.innerHTML = `
            <div class="cart-empty"><strong>Nothing in your bag.</strong>There’s always room for one good thing.</div>`;
        return;
    }

    elements.cartItems.innerHTML = cartItems.map(item => {
        const product = item.product || {};
        const id = Number(product.id);
        const initial = escapeHtml((product.name || 'M').trim().charAt(0).toUpperCase());
        const thumbnail = product.imageUrl
            ? `<img src="${escapeHtml(product.imageUrl)}" alt="" data-fallback="${initial}">`
            : initial;
        return `
            <article class="cart-line">
                <div class="cart-thumb" aria-hidden="true">${thumbnail}</div>
                <div>
                    <h3>${escapeHtml(product.name || 'Everyday essential')}</h3>
                    <p>${money(product.price)} each</p>
                    <div class="quantity-tools" aria-label="Quantity controls">
                        <button type="button" data-decrease="${id}" aria-label="Decrease quantity">−</button>
                        <span>${Number(item.quantity || 0)}</span>
                        <button type="button" data-increase="${id}" aria-label="Increase quantity">+</button>
                        <button class="remove-item" type="button" data-remove="${id}" aria-label="Remove item">×</button>
                    </div>
                </div>
                <span class="cart-line-price">${money(item.totalPrice)}</span>
            </article>`;
    }).join('');

    elements.cartItems.querySelectorAll('.cart-thumb img').forEach(image => {
        image.addEventListener('error', () => {
            image.parentElement.textContent = image.dataset.fallback;
        }, { once: true });
    });
}

async function refreshCart() {
    if (!state.cartId) return;
    state.cart = await api(`/carts/${encodeURIComponent(state.cartId)}`);
    renderCart();
}

async function ensureCart() {
    if (state.cartId) {
        try {
            await refreshCart();
            return;
        } catch (error) {
            if (error.status !== 404) throw error;
            state.cartId = null;
            localStorage.removeItem('morrowCartId');
        }
    }

    const cart = await api('/carts', { method: 'POST' });
    state.cartId = cart.id;
    localStorage.setItem('morrowCartId', state.cartId);
    await refreshCart();
}

function openCart() {
    elements.cartDrawer.classList.add('is-open');
    elements.cartDrawer.setAttribute('aria-hidden', 'false');
    elements.drawerScrim.classList.add('is-visible');
    document.body.classList.add('drawer-open');
}

function closeCart() {
    elements.cartDrawer.classList.remove('is-open');
    elements.cartDrawer.setAttribute('aria-hidden', 'true');
    elements.drawerScrim.classList.remove('is-visible');
    document.body.classList.remove('drawer-open');
}

function setAuthTab(tab) {
    const loginActive = tab === 'login';
    document.querySelector('#login-tab').classList.toggle('is-active', loginActive);
    document.querySelector('#register-tab').classList.toggle('is-active', !loginActive);
    document.querySelector('#login-tab').setAttribute('aria-selected', String(loginActive));
    document.querySelector('#register-tab').setAttribute('aria-selected', String(!loginActive));
    document.querySelector('#login-form').hidden = !loginActive;
    document.querySelector('#register-form').hidden = loginActive;
    elements.authMessage.textContent = '';
    elements.authMessage.classList.remove('is-error');
}

function renderAccount() {
    const signedIn = Boolean(state.user);
    const registerActive = document.querySelector('#register-tab').getAttribute('aria-selected') === 'true';
    document.querySelector('.auth-tabs').hidden = signedIn;
    document.querySelector('#login-form').hidden = signedIn || registerActive;
    document.querySelector('#register-form').hidden = signedIn || !registerActive;
    document.querySelector('#sign-out-button').hidden = !signedIn;
    document.querySelector('#account-intro').textContent = signedIn
        ? `You’re signed in${state.user.name ? ` as ${state.user.name}` : ''}. Ready when you are.`
        : 'Sign in to pick up where you left off, or make a little space for yourself.';
    document.querySelector('.account-label').textContent = signedIn ? 'You' : 'Account';
}

function openAccount(message = '') {
    elements.authMessage.textContent = message;
    elements.authMessage.classList.remove('is-error');
    renderAccount();
    elements.accountDialog.showModal();
}

function signOut() {
    state.token = null;
    state.user = null;
    sessionStorage.removeItem('morrowAccessToken');
    renderAccount();
    elements.accountDialog.close();
    showToast('You’re signed out. See you soon.');
}

async function syncAccount() {
    if (!state.token) {
        renderAccount();
        return;
    }
    try {
        state.user = await api('/auth/me');
    } catch {
        state.token = null;
        state.user = null;
        sessionStorage.removeItem('morrowAccessToken');
    }
    renderAccount();
}

async function addToCart(productId) {
    try {
        await api(`/carts/${encodeURIComponent(state.cartId)}/items`, {
            method: 'POST',
            body: { id: productId }
        });
        await refreshCart();
        showToast('A good choice. Added to your bag.');
    } catch (error) {
        showToast(error.message);
    }
}

async function changeQuantity(productId, quantity) {
    try {
        if (quantity <= 0) {
            await api(`/carts/${encodeURIComponent(state.cartId)}/items/${productId}`, { method: 'DELETE' });
        } else {
            await api(`/carts/${encodeURIComponent(state.cartId)}/items/${productId}`, {
                method: 'PUT',
                body: { quantity }
            });
        }
        await refreshCart();
    } catch (error) {
        showToast(error.message);
    }
}

async function startCheckout() {
    if (!state.cart?.cartItems?.length) {
        showToast('Add something to your bag first.');
        return;
    }
    if (!state.token) {
        closeCart();
        openAccount('Sign in or create an account before checkout.');
        return;
    }

    const button = document.querySelector('#checkout-button');
    button.disabled = true;
    button.textContent = 'Opening secure checkout…';
    try {
        const checkout = await api('/checkout', {
            method: 'POST',
            body: { id: state.cartId }
        });
        if (!checkout?.paymentUrl) throw new Error('The payment provider did not return a checkout link.');
        window.location.assign(checkout.paymentUrl);
    } catch (error) {
        if (error.status === 401) {
            state.token = null;
            state.user = null;
            sessionStorage.removeItem('morrowAccessToken');
            closeCart();
            openAccount('Your session expired. Sign in again to continue.');
        } else {
            showToast(error.message);
        }
    } finally {
        button.disabled = false;
        button.innerHTML = 'Continue to checkout <span aria-hidden="true">↗</span>';
    }
}

async function loadStore() {
    document.querySelector('#current-year').textContent = new Date().getFullYear();
    const [productsResult, cartResult] = await Promise.allSettled([
        api('/products'),
        ensureCart()
    ]);

    if (productsResult.status === 'fulfilled') {
        state.products = productsResult.value || [];
        renderFilters();
        renderProducts();
    } else {
        elements.grid.setAttribute('aria-busy', 'false');
        elements.grid.innerHTML = `
            <div class="catalog-error">
                <h3>We couldn’t reach the shop.</h3>
                <p>Check that the store is connected to its database, then refresh to try again.</p>
                <button class="button button-dark" id="reload-store" type="button">Try again</button>
            </div>`;
    }

    if (cartResult.status === 'rejected') {
        elements.cartItems.innerHTML = '<p class="cart-empty">Your bag could not load just now. Try refreshing the page.</p>';
        showToast('The shopping bag is unavailable. Check your connection and refresh.');
    }

    await syncAccount();
}

elements.grid.addEventListener('click', event => {
    const button = event.target.closest('[data-add-product]');
    if (button) addToCart(Number(button.dataset.addProduct));
});

elements.filters.addEventListener('click', event => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    state.category = button.dataset.category;
    renderFilters();
    renderProducts();
});

elements.search.addEventListener('input', event => {
    state.search = event.target.value.trim();
    renderProducts();
});

elements.cartItems.addEventListener('click', event => {
    const increase = event.target.closest('[data-increase]');
    const decrease = event.target.closest('[data-decrease]');
    const remove = event.target.closest('[data-remove]');
    if (increase || decrease || remove) {
        const button = increase || decrease || remove;
        const productId = Number(button.dataset.increase || button.dataset.decrease || button.dataset.remove);
        const item = (state.cart?.cartItems || []).find(cartItem => Number(cartItem.product?.id) === productId);
        const quantity = Number(item?.quantity || 0);
        if (increase) changeQuantity(productId, quantity + 1);
        if (decrease) changeQuantity(productId, quantity - 1);
        if (remove) changeQuantity(productId, 0);
    }
});

document.querySelector('#cart-open').addEventListener('click', openCart);
document.querySelector('#cart-close').addEventListener('click', closeCart);
document.querySelector('#continue-shopping').addEventListener('click', closeCart);
document.querySelector('#drawer-scrim').addEventListener('click', closeCart);
document.querySelector('#checkout-button').addEventListener('click', startCheckout);
document.querySelector('#account-open').addEventListener('click', () => openAccount());
document.querySelector('#account-close').addEventListener('click', () => elements.accountDialog.close());
document.querySelector('#product-grid').addEventListener('click', event => {
    if (event.target.closest('#reload-store')) window.location.reload();
});
document.querySelector('#login-tab').addEventListener('click', () => setAuthTab('login'));
document.querySelector('#register-tab').addEventListener('click', () => setAuthTab('register'));
document.querySelector('#sign-out-button').addEventListener('click', signOut);

document.querySelector('#login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
        const result = await api('/auth/login', {
            method: 'POST',
            body: { email: form.get('email'), password: form.get('password') }
        });
        state.token = result.token;
        sessionStorage.setItem('morrowAccessToken', state.token);
        await syncAccount();
        elements.accountDialog.close();
        showToast('Welcome back.');
    } catch (error) {
        elements.authMessage.textContent = error.message || 'Check your email and password, then try again.';
        elements.authMessage.classList.add('is-error');
    }
});

document.querySelector('#register-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = { email: form.get('email'), password: form.get('password') };
    let accountCreated = false;
    try {
        await api('/users', {
            method: 'POST',
            body: { name: form.get('name'), ...credentials }
        });
        accountCreated = true;
        const result = await api('/auth/login', { method: 'POST', body: credentials });
        state.token = result.token;
        sessionStorage.setItem('morrowAccessToken', state.token);
        await syncAccount();
        elements.accountDialog.close();
        showToast('Your account is ready. Welcome to Morrow.');
    } catch (error) {
        if (accountCreated) {
            setAuthTab('login');
            elements.authMessage.textContent = 'Your account was created, but sign-in could not finish. Please sign in with your new account.';
        } else {
            elements.authMessage.textContent = error.message || 'We could not create your account. Please try again.';
        }
        elements.authMessage.classList.add('is-error');
    }
});

document.querySelector('#newsletter-form').addEventListener('submit', event => {
    event.preventDefault();
    document.querySelector('#newsletter-message').textContent = 'Thanks for your interest — newsletter sign-up is not connected yet.';
});

document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeCart();
});

loadStore();