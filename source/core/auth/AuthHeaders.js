import {getOAuthClient} from "./OAuthClient";

export async function getAuthHeaders(networkProperties = {}) {
    const headers = {};
    const client = getOAuthClient();
    if (client !== null) {
        const token = await client.getValidToken();
        if (token) {
            headers['Authorization'] = 'Bearer ' + token;
        }
    } else if (networkProperties.connectorOpts) {
        const opts = networkProperties.connectorOpts;
        if ('username' in opts && 'password' in opts) {
            headers['Authorization'] = 'Basic ' + btoa(opts.username + ':' + opts.password);
        } else {
            for (const key in opts) {
                headers[key] = opts[key];
            }
        }
    }
    return headers;
}


/**
 * Resolve fetch credentials mode for ConSys/SWE requests.
 * Requests authenticating via an explicit Authorization header (Bearer Federation Token
 * or Basic credentials) use 'same-origin' so cross-origin federated requests do not send
 * unrelated cookies or require Access-Control-Allow-Credentials: true on peers whose CORS
 * policy restricts credentials on wildcard origins. Same-origin cookies still apply.
 */
export function resolveFetchCredentials(headers) {
    if (headers && typeof headers === 'object') {
        for (const key of Object.keys(headers)) {
            if (
                key.toLowerCase() === 'authorization' &&
                typeof headers[key] === 'string' &&
                headers[key].trim().length > 0
            ) {
                return 'same-origin';
            }
        }
    }

    return 'include';
}