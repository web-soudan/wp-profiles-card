#!/usr/bin/env node

/**
 * `src/generated/` を生成するビルドスクリプト。
 *
 * Cloudflare Workers にはファイルシステムが無いため、実行時に読んでいたものを
 * 事前に JS モジュールへ埋め込む。
 *
 * - badge-icons.js : バッジアイコンの SVG（移行前は fs.readFileSync で都度読んでいた）
 * - pages.js       : readme / create / changelog の md を HTML 化したもの
 *
 * `npm run dev` / `npm run deploy` の前に必ず実行される。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';

const rootDir = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const iconDir = path.join( rootDir, 'assets/static/images/svg' );
const outDir = path.join( rootDir, 'src/generated' );

/** 静的ページとして書き出す md ファイルと、そのページタイトル。 */
const PAGE_SOURCES = [
	{ key: 'index', file: 'readme.md', title: 'Welcome to CardPress - WordPress Profile Card' },
	{ key: 'create', file: 'create.md', title: 'CardPress - WordPress Profile Card - Create' },
	{ key: 'changelog', file: 'changelog.md', title: 'CardPress - WordPress Profile Card - Changelog' },
];

/**
 * 先頭の YAML フロントマターがあれば取り除く。
 *
 * 移行前は gray-matter が担っていた処理。現状の md には付いていないが、
 * 追記されたときに本文へ混ざらないよう最低限の除去だけ残しておく。
 *
 * @param {string} source md の中身。
 * @returns {string} フロントマターを除いた本文。
 */
function stripFrontMatter( source ) {
	const match = source.match( /^---\r?\n[\s\S]*?\r?\n---\r?\n/ );

	return match ? source.slice( match[ 0 ].length ) : source;
}

/**
 * バッジアイコンの SVG をすべて読み込んでモジュール化する。
 *
 * SVG は <svg> ラッパごと埋め込む。カード側の CSS が
 * `.badge-xxx svg path { fill: ... }` という形で入れ子の <svg> を前提にしているため、
 * ラッパを外すと色が当たらなくなる。
 *
 * @returns {number} 埋め込んだアイコン数。
 */
function buildBadgeIcons() {
	const icons = {};

	for ( const file of fs.readdirSync( iconDir ).sort() ) {
		if ( ! file.endsWith( '.svg' ) ) {
			continue;
		}

		icons[ file.slice( 0, -4 ) ] = fs.readFileSync( path.join( iconDir, file ), 'utf8' ).trim();
	}

	const body = Object.entries( icons )
		.map( ( [ key, value ] ) => `\t${ JSON.stringify( key ) }: ${ JSON.stringify( value ) },` )
		.join( '\n' );

	fs.writeFileSync(
		path.join( outDir, 'badge-icons.js' ),
		`// scripts/build-generated.mjs が生成しています。直接編集しないでください。\nexport const BADGE_ICONS = {\n${ body }\n};\n`
	);

	return Object.keys( icons ).length;
}

/**
 * md ファイルを HTML 化してモジュール化する。
 *
 * @returns {number} 書き出したページ数。
 */
function buildPages() {
	const md = new MarkdownIt( { html: true } );
	const pages = {};

	for ( const { key, file, title } of PAGE_SOURCES ) {
		const source = fs.readFileSync( path.join( rootDir, file ), 'utf8' );

		pages[ key ] = { title, html: md.render( stripFrontMatter( source ) ) };
	}

	const body = Object.entries( pages )
		.map( ( [ key, value ] ) => `\t${ JSON.stringify( key ) }: ${ JSON.stringify( value ) },` )
		.join( '\n' );

	fs.writeFileSync(
		path.join( outDir, 'pages.js' ),
		`// scripts/build-generated.mjs が生成しています。直接編集しないでください。\nexport const PAGES = {\n${ body }\n};\n`
	);

	return Object.keys( pages ).length;
}

fs.mkdirSync( outDir, { recursive: true } );

const iconCount = buildBadgeIcons();
const pageCount = buildPages();

console.log( `Generated src/generated/badge-icons.js (${ iconCount } icons)` );
console.log( `Generated src/generated/pages.js (${ pageCount } pages)` );
