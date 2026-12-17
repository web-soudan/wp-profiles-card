/**
 * 静的ページ（/ , /create , /changelog）。
 *
 * 移行前は readme.md などを実行時にディスクから読んで markdown-it で変換していた。
 * Workers ではファイルが読めないうえ毎回変換するのも無駄なので、
 * ビルド時に HTML 化したもの（src/generated/pages.js）を返す。
 */

import { Hono } from 'hono';
import { PAGES } from '../generated/pages.js';
import { CACHE_CONTROL } from '../lib/cache.js';
import { applySiteUrl, getSiteUrl } from '../lib/site.js';
import { renderPage } from '../views/layout.js';

const pages = new Hono();

/** URL のパスと生成済みページの対応。 */
const ROUTES = {
	'/': 'index',
	'/create': 'create',
	'/changelog': 'changelog',
};

for ( const [ path, key ] of Object.entries( ROUTES ) ) {
	pages.get( path, ( c ) => {
		const siteUrl = getSiteUrl( c );
		const page = PAGES[ key ];

		return c.html(
			renderPage( {
				title: page.title,
				siteUrl,
				content: applySiteUrl( page.html, siteUrl ),
			} ),
			200,
			{ 'Cache-Control': CACHE_CONTROL }
		);
	} );
}

export default pages;
