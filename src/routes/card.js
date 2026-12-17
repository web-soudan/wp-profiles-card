/**
 * GET /card — プロフィールカードを SVG で返す。
 */

import { Hono } from 'hono';
import { CACHE_CONTROL, NO_CACHE_CONTROL, getProfile } from '../lib/cache.js';
import { renderBadgesSVG, renderCard } from '../lib/draw-card.js';
import { normalizeUsername, parseCardParams } from '../lib/params.js';
import { ProfileNotFoundError } from '../lib/profile.js';
import { getSiteUrl } from '../lib/site.js';
import { renderUserNotFound } from '../views/layout.js';

const card = new Hono();

card.get( '/card', async ( c ) => {
	const siteUrl = getSiteUrl( c );
	const username = normalizeUsername( c.req.query( 'username' ) );

	if ( ! username ) {
		return c.html(
			renderUserNotFound( {
				username: c.req.query( 'username' ) ?? '',
				siteUrl,
				message: 'Missing or invalid username parameter.',
			} ),
			400,
			{ 'Cache-Control': NO_CACHE_CONTROL }
		);
	}

	const params = parseCardParams( c.req.query() );

	let user;

	try {
		user = await getProfile( c.env, username, params.refresh );
	} catch ( error ) {
		const notFound = error instanceof ProfileNotFoundError;

		if ( ! notFound ) {
			console.error( 'Failed to build card:', error?.stack ?? error );
		}

		return c.html(
			renderUserNotFound( {
				username,
				siteUrl,
				message: notFound ? error.message : 'Failed to build the card. Please try again later.',
			} ),
			notFound ? 404 : 502,
			{ 'Cache-Control': NO_CACHE_CONTROL }
		);
	}

	return c.body( buildCardSvg( user, params ), 200, {
		'Content-Type': 'image/svg+xml; charset=utf-8',
		'Content-Security-Policy': "img-src * 'self' data: https:;",
		'Cache-Control': params.refresh ? NO_CACHE_CONTROL : CACHE_CONTROL,
	} );
} );

/**
 * カードの高さを計算して SVG を組み立てる。
 *
 * 高さの計算式は移行前（routes/index.js）と同じ。
 *
 * @param {object} user   プロフィール情報。
 * @param {object} params 検証済みの表示オプション。
 * @returns {string} SVG。
 */
function buildCardSvg( user, params ) {
	const name = user.name;
	const initials = name.charAt( 0 ) + name.substring( name.lastIndexOf( ' ' ) + 1 ).charAt( 0 );
	const badges = renderBadgesSVG( user.badges, params.displayBadges );
	const badgesCount = user.badges.length;

	// ヘッダーを隠すときは上部の余白を詰める。
	const defaultHeight = 'true' === params.displayHeader ? 145 : 50;
	const dynHeight =
		'true' === params.displayBadges
			? defaultHeight +
				32 * Math.floor( badgesCount > 4 ? badgesCount / 2 : badgesCount ) +
				( badgesCount % 2 === 0 ? 0 : 30 )
			: defaultHeight;

	return renderCard(
		user.userName,
		name,
		initials,
		user.memberSince,
		user.avatarDataUri ?? '',
		badges,
		dynHeight,
		params.displayHeader,
		params.headerColor,
		params.nameColor,
		params.subHeaderColor,
		params.badgeLabelColor,
		params.foreground,
		params.linkProfile,
		params.displayAvatar
	);
}

export default card;
