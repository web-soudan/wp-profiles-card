/**
 * WordPress.org のプロフィールページをスクレイピングしてカード用データを取り出す。
 *
 * 上流（donini/wp-profiles-card）は WordPress.org 側のマークアップ変更に追従する
 * 修正を継続的に入れてくる。取り込みを手作業でできるよう、`parseProfile()` の中身は
 * 上流 `process.js` の `processCard()` と同じ構造・同じ変数名・同じコメントを保つこと。
 * 変更は fetch への置き換えとエラー処理の追加にとどめる。
 */

import * as cheerio from 'cheerio/slim';
import { Buffer } from 'node:buffer';

/** WordPress.org プロフィールページのベース URL。 */
export const WP_PROFILE_URL = 'https://profiles.wordpress.org/';

/** WordPress.org へ送る User-Agent。誰からのアクセスか分かるようにしておく。 */
const USER_AGENT = 'wp-profiles-card (+https://github.com/web-soudan/wp-profiles-card)';

/** 該当ユーザーが見つからなかったことを表すエラー。 */
export class ProfileNotFoundError extends Error {
	/**
	 * @param {string} username 対象のユーザー名。
	 */
	constructor( username ) {
		super( `WordPress.org profile not found: ${ username }` );
		this.name = 'ProfileNotFoundError';
		this.username = username;
	}
}

/**
 * プロフィールページを取得してパースする。
 *
 * @param {string} username WordPress.org のユーザー名（検証済みのもの）。
 * @returns {Promise<object>} カード描画に必要なユーザー情報。
 * @throws {ProfileNotFoundError} ページが取得できなかった場合。
 */
export async function fetchProfile( username ) {
	const response = await fetch( WP_PROFILE_URL + encodeURIComponent( username ), {
		headers: {
			'user-agent': USER_AGENT,
			accept: 'text/html',
		},
	} );

	if ( ! response.ok ) {
		throw new ProfileNotFoundError( username );
	}

	const user = parseProfile( username, await response.text() );

	// 氏名が取れないページはプロフィールとして成立していない（削除済みユーザーなど）。
	if ( ! user.name ) {
		throw new ProfileNotFoundError( username );
	}

	return user;
}

/**
 * プロフィールページの HTML からユーザー情報を抽出する。
 *
 * ここのセレクタは上流の `process.js` と一対一で対応させる。上流に修正が入ったら
 * この関数だけを差分どおりに書き換えれば追従できる。
 *
 * @param {string} username WordPress.org のユーザー名。
 * @param {string} html     プロフィールページの HTML。
 * @returns {object} ユーザー情報。
 */
export function parseProfile( username, html ) {
	const $ = cheerio.load( html );
	let user = {};
	let badges = [];

	// Extracting name, avatar, and member since fields.
	// The header was redesigned (wp-p2-hero): the name is now a plain <h2> with no
	// inner <a>, so fall back to the <h2> text. The avatar <img> still carries the
	// `.avatar` class and member-since markup is unchanged.
	const header = $( 'header.site-header' );
	const name = ( header.find( 'h2 a' ).text() || header.find( 'h2' ).first().text() ).trim();
	const avatar = header.find( 'img.avatar' ).attr( 'src' );
	const memberSince = $( '#user-meta li' ).find( '#user-member-since strong' ).text();

	// Extracting profile badges
	// WordPress renders each badge as `<span class="medal badge-xxx">` containing
	// an icon span `.mi` (either a dashicon: `mi dashicons dashicons-yyy`, or a
	// plain letter for badges that ship a custom SVG) and a name span `.mn`.
	$( '.wp-p2-badges-block .medal' ).each( ( i, item ) => {
		const $item = $( item );

		// Badge color class, e.g. "badge-code".
		const badgeClass = ( $item.attr( 'class' ) || '' ).replace( 'medal', '' ).trim();

		// Resolve the icon class. When the badge uses a dashicon we keep it (it maps
		// to a `dashicons-yyy.svg` file); otherwise we fall back to the per-badge SVG
		// named `dashicons-<badgeClass>.svg`.
		const miClass = $item.find( '.mi' ).attr( 'class' ) || '';
		const dashMatch = miClass.match( /dashicons-[\w-]+/ );
		const iconClass = dashMatch ? `dashicons ${ dashMatch[ 0 ] }` : `dashicons-${ badgeClass }`;

		const badge = {
			// Format kept compatible with renderBadgesSVG: the dashicon class must be
			// last so the icon filename can be derived from the end of the string.
			class: `${ badgeClass } ${ iconClass }`.trim(),
			name: $item.find( '.mn' ).text().trim(),
		};
		if ( badge.name !== '' ) {
			badges.push( badge );
		}
	} );

	// Assigning values - Loading the array
	user[ 'userName' ] = username;
	user[ 'name' ] = name;
	user[ 'avatar' ] = avatar;
	user[ 'memberSince' ] = memberSince;
	user[ 'badges' ] = badges;

	return user;
}

/**
 * アバター画像を取得して data URI に変換する。
 *
 * SVG は GitHub の README 等に埋め込まれる。外部画像を参照したままだと表示が
 * ブロックされるため、移行前と同じく画像本体を SVG に埋め込む。
 *
 * @param {string|undefined} avatarUrl プロフィールページから取得した画像 URL。
 * @returns {Promise<string>} data URI。取得できなかった場合は空文字。
 */
export async function fetchAvatarDataUri( avatarUrl ) {
	if ( ! avatarUrl ) {
		return '';
	}

	try {
		const response = await fetch( avatarUrl, { headers: { 'user-agent': USER_AGENT } } );

		if ( ! response.ok ) {
			return '';
		}

		const contentType = response.headers.get( 'content-type' ) || 'image/jpeg';
		const base64 = Buffer.from( await response.arrayBuffer() ).toString( 'base64' );

		return `data:${ contentType };base64,${ base64 }`;
	} catch ( error ) {
		// アバターが取れなくてもカード自体は描ける（イニシャルが表示される）。
		console.warn( 'Failed to fetch avatar:', error?.message ?? error );
		return '';
	}
}
