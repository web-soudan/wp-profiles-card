/**
 * サイト URL の解決。
 *
 * 独自ドメインが決まるまでは *.workers.dev でも動かせるよう、
 * SITE_URL が未設定ならリクエスト URL からオリジンを組み立てる。
 */

/** ドキュメント内でサイト URL に置き換えるプレースホルダー。 */
const SITE_URL_PLACEHOLDER = /\{\{SITE_URL\}\}/g;

/**
 * このサイトの URL を返す（末尾スラッシュなし）。
 *
 * @param {import('hono').Context} c Hono のコンテキスト。
 * @returns {string} サイト URL。
 */
export function getSiteUrl( c ) {
	const configured = c.env?.SITE_URL;

	if ( configured ) {
		return configured.replace( /\/+$/, '' );
	}

	return new URL( c.req.url ).origin;
}

/**
 * ドキュメント内の {{SITE_URL}} を実際のサイト URL に差し替える。
 *
 * readme.md / create.md には自ドメインを指す URL 例が出てくる。ドメインを
 * ハードコードせずに済むよう、プレースホルダーで書いておいて表示時に置換する。
 *
 * @param {string} html    置換対象の HTML。
 * @param {string} siteUrl サイト URL。
 * @returns {string} 置換後の HTML。
 */
export function applySiteUrl( html, siteUrl ) {
	return html.replace( SITE_URL_PLACEHOLDER, siteUrl );
}
