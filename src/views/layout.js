/**
 * HTML ページのテンプレート。
 *
 * 移行前は EJS（views/*.ejs）を実行時にコンパイルしていた。Workers は動的な
 * コード生成を許可していないため EJS は動かない。テンプレートリテラルで置き換える。
 *
 * 併せて、上流から引き継いでいた以下を除去した。
 * - Google Analytics タグ（上流作者のプロパティに自社訪問者のアクセスが送られていた）
 * - cardpress.us 固定の OGP（og:url / og:site_name）
 * - `../static/...` という相対パス指定（/create から参照すると 404 になっていた）
 */

import { escapeHtml } from '../lib/escape.js';

/** OGP などで使うサイト名。 */
const SITE_NAME = 'CardPress';

/** メタディスクリプションの既定値。 */
const DEFAULT_DESCRIPTION =
	'Create a shareable card of your WordPress.org profile. Showcase your badges, avatar, and contributions—perfect for GitHub, portfolios, and more.';

/**
 * ページ全体の HTML を組み立てる。
 *
 * @param {object} params             パラメータ。
 * @param {string} params.title       <title> に入れる文字列。
 * @param {string} params.siteUrl     このサイトの URL（末尾スラッシュなし）。
 * @param {string} params.content     <body> に流し込む HTML。
 * @param {string} [params.description] メタディスクリプション。
 * @returns {string} HTML。
 */
export function renderPage( { title, siteUrl, content, description = DEFAULT_DESCRIPTION } ) {
	return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="X-UA-Compatible" content="ie=edge">
    <meta name="title" content="${ escapeHtml( title ) }">
    <meta name="description" content="${ escapeHtml( description ) }">
    <meta property="og:title" content="${ escapeHtml( title ) }" />
    <meta property="og:description" content="${ escapeHtml( description ) }" />
    <meta property="og:url" content="${ escapeHtml( siteUrl ) }/" />
    <meta property="og:site_name" content="${ escapeHtml( SITE_NAME ) }" />
    <meta property="og:image" content="/static/images/CardPress-SEO-Image.jpg" />

    <title>${ escapeHtml( title ) }</title>

    <link rel="apple-touch-icon" sizes="180x180" href="/static/images/favicon/apple-touch-icon.png">
    <link rel="icon" type="image/png" sizes="32x32" href="/static/images/favicon/favicon-32x32.png">
    <link rel="icon" type="image/png" sizes="16x16" href="/static/images/favicon/favicon-16x16.png">
    <link rel="manifest" href="/static/images/favicon/site.webmanifest">

    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0-alpha3/dist/css/bootstrap.min.css"
        rel="stylesheet" integrity="sha384-KK94CHFLLe+nY2dmCWGMq91rCGa5gtU4mk92HdvYe+M/SXH301p5ILy+dN9+nJOZ"
        crossorigin="anonymous">
    <link rel="stylesheet" href="/static/stylesheets/style.css">
</head>
<body class="markdown-body">
${ content }
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0-alpha3/dist/js/bootstrap.bundle.min.js"
    integrity="sha384-ENjdO4Dr2bkBIFxQpeoTz1HIcje39Wm4jDKdf19U8gI4ddQ3GYNS7NTKfAdVQSZe"
    crossorigin="anonymous"></script>
</body>
</html>`;
}

/**
 * ユーザーが見つからなかったときのページを組み立てる。
 *
 * @param {object} params          パラメータ。
 * @param {string} params.username 指定されたユーザー名。
 * @param {string} params.siteUrl  このサイトの URL（末尾スラッシュなし）。
 * @param {string} params.message  画面に出すエラーメッセージ。
 * @returns {string} HTML。
 */
export function renderUserNotFound( { username, siteUrl, message } ) {
	const profileUrl = `https://profiles.wordpress.org/${ encodeURIComponent( username ?? '' ) }`;

	const content = `
<h3>User Not Found</h3>
<p>Please confirm if the WordPress Profile username (<a href="${ escapeHtml( profileUrl ) }" target="_blank">@${ escapeHtml( username ?? '' ) }</a>) is correct.</p>
<p>Check documentation on how to create a WordPress Card clicking <a href="${ escapeHtml( siteUrl ) }/">here</a>.</p>
<p>${ escapeHtml( message ) }</p>`;

	return renderPage( { title: 'User Not Found', siteUrl, content } );
}
