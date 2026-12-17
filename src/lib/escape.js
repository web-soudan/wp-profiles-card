/**
 * SVG / HTML に文字列を埋め込む前のエスケープ処理をまとめる。
 *
 * WordPress.org 由来の表示名やバッジ名には `&` が含まれることがあり、
 * 素のまま埋め込むと SVG そのものが壊れる（パースエラーで画像が表示されない）。
 */

/**
 * XML の特殊文字をエスケープする。
 * テキストノード・属性値のどちらに入れる場合でも安全な結果を返す。
 *
 * @param {unknown} value 埋め込みたい値。
 * @returns {string} エスケープ済みの文字列。
 */
export function escapeXml( value ) {
	return String( value ?? '' )
		.replace( /&/g, '&amp;' )
		.replace( /</g, '&lt;' )
		.replace( />/g, '&gt;' )
		.replace( /"/g, '&quot;' )
		.replace( /'/g, '&apos;' );
}

/**
 * HTML に埋め込む値をエスケープする。
 *
 * @param {unknown} value 埋め込みたい値。
 * @returns {string} エスケープ済みの文字列。
 */
export function escapeHtml( value ) {
	return escapeXml( value );
}
