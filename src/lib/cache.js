/**
 * キャッシュ層。
 *
 * 移行前はディスク上に完成した card.svg を永久保存していたため、色パラメータの
 * 組み合わせごとにキャッシュが必要で、かつバッジが増えても更新されなかった。
 * ここでは 2 層に分ける。
 *
 * 1. KV  : スクレイピング結果とアバターの data URI（重い外部アクセスの結果）を保存する。
 *          色パラメータに依存しないので 1 ユーザー 1 エントリで済む。
 * 2. CDN : 完成した SVG は Cache-Control に任せる。URL 単位なので色違いも自動で分かれる。
 */

import { fetchAvatarDataUri, fetchProfile } from './profile.js';

/** KV のキー接頭辞。データ構造を変えたらここのバージョンを上げてキャッシュを捨てる。 */
const PROFILE_KEY_PREFIX = 'profile:v1:';

/** KV に置いたプロフィールの生存期間（秒）。 */
const PROFILE_TTL_SECONDS = 21600;

/** 生成した SVG / JSON に付けるキャッシュヘッダー。 */
export const CACHE_CONTROL = 'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400';

/** キャッシュさせたくないレスポンスに付けるヘッダー。 */
export const NO_CACHE_CONTROL = 'no-store';

/**
 * プロフィールを取得する。KV にあればそれを返し、無ければ取得して保存する。
 *
 * @param {object}  env      Worker の環境（PROFILE_CACHE バインディングを含む）。
 * @param {string}  username 検証済みのユーザー名。
 * @param {boolean} refresh  true ならキャッシュを無視して取得し直す。
 * @returns {Promise<object>} ユーザー情報 + avatarDataUri。
 */
export async function getProfile( env, username, refresh = false ) {
	const key = PROFILE_KEY_PREFIX + username;
	const kv = env?.PROFILE_CACHE;

	if ( kv && ! refresh ) {
		const cached = await kv.get( key, 'json' );

		if ( cached ) {
			return cached;
		}
	}

	const user = await fetchProfile( username );

	user.avatarDataUri = await fetchAvatarDataUri( user.avatar );
	user.fetchedAt = new Date().toISOString();

	if ( kv ) {
		await kv.put( key, JSON.stringify( user ), { expirationTtl: PROFILE_TTL_SECONDS } );
	}

	return user;
}
