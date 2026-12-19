export function safeReturnPath(value) {
    if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
    try {
        const url = new URL(value, window.location.origin);
        const path = decodeURIComponent(url.pathname);
        if (url.origin !== window.location.origin || path.startsWith('//') ||
            path.includes('\\') || /^\/(login|register)\/*$/i.test(path)) return '/';
        return url.pathname + url.search + url.hash;
    } catch {
        return '/';
    }
}

export function authPath(page, destination) {
    const path = safeReturnPath(destination);
    return path === '/' ? page : page + '?redirect=' + encodeURIComponent(path);
}

export function loginFor({ pathname, search, hash }) {
    return authPath('/login', pathname + search + hash);
}
