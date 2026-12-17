/**
 * クエリパラメータの検証・正規化。
 *
 * 移行前は値を一切検証せずに URL・ファイルパス・SVG の <style> へ連結していた。
 * ここで受け付ける値をホワイトリストに絞り、想定外の入力は既定値へ倒す。
 */

/** WordPress.org のユーザー名として受け付けるパターン。 */
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,60}$/;

/** 色パラメータとして受け付けるパターン（# なしの HEX）。 */
const COLOR_PATTERN = /^[0-9a-fA-F]{3,8}$/;

/** 色パラメータの既定値。 */
const DEFAULT_COLORS = {
	headerColor: '191E23',
	nameColor: '191E23',
	subHeaderColor: '82878C',
	badgeLabelColor: '23282D',
	foreground: 'ffffff',
};

/**
 * ユーザー名を正規化する。
 *
 * @param {unknown} raw クエリから受け取った生の値。
 * @returns {string|null} 正規化したユーザー名。不正な値なら null。
 */
export function normalizeUsername( raw ) {
	if ( 'string' !== typeof raw ) {
		return null;
	}

	const username = raw.trim().toLowerCase();

	return USERNAME_PATTERN.test( username ) ? username : null;
}

/**
 * 真偽値パラメータを 'true' / 'false' の文字列へ正規化する。
 *
 * 描画側が `'true' === value` で判定するため、移行前と同じく文字列で扱う。
 *
 * @param {unknown} raw          クエリから受け取った生の値。
 * @param {string}  defaultValue 未指定時の値（'true' または 'false'）。
 * @returns {string} 'true' または 'false'。
 */
function toFlag( raw, defaultValue ) {
	if ( undefined === raw ) {
		return defaultValue;
	}

	return 'true' === raw ? 'true' : 'false';
}

/**
 * 色パラメータを検証する。HEX として不正なら既定値へ倒す。
 *
 * @param {unknown} raw          クエリから受け取った生の値。
 * @param {string}  defaultValue 既定の色（# なしの HEX）。
 * @returns {string} 検証済みの色。
 */
function toColor( raw, defaultValue ) {
	return COLOR_PATTERN.test( raw ?? '' ) ? raw : defaultValue;
}

/**
 * /card のクエリパラメータをまとめて解釈する。
 *
 * @param {Record<string, string>} query Hono の c.req.query() の戻り値。
 * @returns {object} 描画に渡すオプション一式。
 */
export function parseCardParams( query ) {
	return {
		displayBadges: toFlag( query.badges, 'true' ),
		displayHeader: toFlag( query.header, 'true' ),
		displayAvatar: toFlag( query.avatar, 'true' ),
		linkProfile: toFlag( query.link, 'false' ),
		refresh: 'true' === query.refresh,
		headerColor: toColor( query.headerColor, DEFAULT_COLORS.headerColor ),
		nameColor: toColor( query.nameColor, DEFAULT_COLORS.nameColor ),
		subHeaderColor: toColor( query.subHeaderColor, DEFAULT_COLORS.subHeaderColor ),
		badgeLabelColor: toColor( query.badgeLabelColor, DEFAULT_COLORS.badgeLabelColor ),
		foreground: toColor( query.foreground, DEFAULT_COLORS.foreground ),
	};
}
