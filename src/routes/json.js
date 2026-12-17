/**
 * GET /json — プロフィール情報を JSON で返す。
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { CACHE_CONTROL, NO_CACHE_CONTROL, getProfile } from '../lib/cache.js';
import { normalizeUsername } from '../lib/params.js';
import { ProfileNotFoundError } from '../lib/profile.js';

const json = new Hono();

json.use( '/json', cors() );

json.get( '/json', async ( c ) => {
	const username = normalizeUsername( c.req.query( 'username' ) );

	if ( ! username ) {
		return c.json( { error: 'Missing or invalid username parameter' }, 400, {
			'Cache-Control': NO_CACHE_CONTROL,
		} );
	}

	const refresh = 'true' === c.req.query( 'refresh' );

	try {
		const user = await getProfile( c.env, username, refresh );

		// avatarDataUri / fetchedAt は内部用。移行前と同じ形だけを返す。
		return c.json(
			{
				userName: user.userName,
				name: user.name,
				avatar: user.avatar,
				memberSince: user.memberSince,
				badges: user.badges,
			},
			200,
			{ 'Cache-Control': refresh ? NO_CACHE_CONTROL : CACHE_CONTROL }
		);
	} catch ( error ) {
		if ( ! ( error instanceof ProfileNotFoundError ) ) {
			console.error( 'Failed to load profile:', error?.stack ?? error );
		}

		return c.json(
			{ error: 'Error checking profile data', details: error.message },
			error instanceof ProfileNotFoundError ? 404 : 502,
			{ 'Cache-Control': NO_CACHE_CONTROL }
		);
	}
} );

export default json;
