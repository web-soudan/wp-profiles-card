/**
 * Cloudflare Workers のエントリポイント。
 *
 * /static/** は Workers Static Assets（assets/ ディレクトリ）が先に処理するため、
 * ここには到達しない。
 */

import { Hono } from 'hono';
import card from './routes/card.js';
import json from './routes/json.js';
import pages from './routes/pages.js';
import { NO_CACHE_CONTROL } from './lib/cache.js';
import { getSiteUrl } from './lib/site.js';
import { renderPage } from './views/layout.js';

const app = new Hono();

app.route( '/', card );
app.route( '/', json );
app.route( '/', pages );

app.notFound( ( c ) =>
	c.html(
		renderPage( {
			title: 'Not Found',
			siteUrl: getSiteUrl( c ),
			content: '<h3>Not Found</h3><p>The page you requested does not exist.</p>',
		} ),
		404,
		{ 'Cache-Control': NO_CACHE_CONTROL }
	)
);

app.onError( ( error, c ) => {
	console.error( 'Unhandled error:', error?.stack ?? error );

	return c.html(
		renderPage( {
			title: 'Error',
			siteUrl: getSiteUrl( c ),
			content: '<h3>Error</h3><p>Something went wrong. Please try again later.</p>',
		} ),
		500,
		{ 'Cache-Control': NO_CACHE_CONTROL }
	);
} );

export default app;
