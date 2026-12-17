# Welcome to CardPress

Have you considered sharing your public <a href="https://wordpress.org/" target="_blank">WordPress.org</a> profile? You can now present it in a card format that showcases your achievements. This card displays your avatar, name, badges, and more.

CardPress creates an image that can be easily shared using a URL or Markdown. Additionally, it fully supports <a href="https://docs.github.com/en/get-started/start-your-journey/setting-up-your-profile#adding-a-profile-readme" target="_blank">GitHub profile pages.</a>

## Contents
- [Profile Wizard](#profile-wizard)
- [Accessing Card](#accessing-card)
    - [Parameters](#parameters)
- [JSON Data](#json-data)
- [Self-hosting](#self-hosting)
- [Collaborate](#collaborate---report-issues--suggestions-)
- [Changelog](#stay-updated-with-our-changelog-)

## Profile Wizard 🆕

Easily craft a personalized profile card — pick your colors, control what’s visible, and share it anywhere with a link, Markdown, JSON, or a ready-to-save image. Check out here <a href="{{SITE_URL}}/create">CardPress Profile Creator</a>.

## Accessing Card
To access your card, reach the link below and replace the username with your WordPress profile name.

```md
{{SITE_URL}}/card?username=[YOUR_USERNAME_HERE]
```

If you want to use your card in a markdown file, just copy & paste the code below, by putting your WordPress username into the username variable.

```md
[![My WordPress Activity]({{SITE_URL}}/card?username=[YOUR_USERNAME_HERE]&badges=true)]({{SITE_URL}}/)
```

![CardPress Example]({{SITE_URL}}/static/images/CardExample.jpg "CardPress Example")


#### Parameters
- **avatar** [true|false] default true: Show / Hide profile avatar
- **badges** [true|false] default true: Show / Hide profile badges
- **header** [true|false] default true: Show / Hide header section (avatar, name, username, member since)
- **refresh** [true|false] default false: Refresh profile card content
- **link** [true|false] default false: Add or not WordPress profile link to the card
- **headerColor** [HEX COLOR] default value _191E23_
- **nameColor** [HEX COLOR] default value _191E23_
- **subHeaderColor** [HEX COLOR] default value _82878C_
- **badgeLabelColor** [HEX COLOR] default value _23282D_
- **foreground** [HEX COLOR] default value _FFFFFF_

Colors are validated as HEX values without the leading `#`. Anything else falls back to the default.

## JSON Data

Want to customize how WordPress profiles are displayed? No worries! You can access the profile information using the JSON data output. This means you’re free to use the data in your own layout, design, or even integrate it into another system—whatever works best for your needs. Usage below:

```md
{{SITE_URL}}/json?username=[YOUR_USERNAME_HERE]
```

### JSON Data Output Format
```md
{
  "userName": "rodrigodonini",
  "name": "Rodrigo Donini",
  "avatar": "https://secure.gravatar.com/avatar/c8cf504e5ae3826eb87591aa4f6658e912bc658a0d8aa487ad90b4ce26ff7f24?s=100&d=mm&r=g",
  "memberSince": "December 18th, 2013",
  "badges": [
    {
      "class": "badge item dashicons badge-community-contributor dashicons-groups",
      "name": "Community Contributor"
    },
    {
      "class": "badge item dashicons badge-organizer dashicons-nametag",
      "name": "Meetup Organizer"
    },
    {
      "class": "badge item dashicons badge-plugins dashicons-admin-plugins",
      "name": "Plugin Developer"
    },
    {
      "class": "badge item dashicons badge-translation-contributor dashicons-translation",
      "name": "Translation Contributor"
    },
    {
      "class": "badge item dashicons badge-organizer dashicons-tickets",
      "name": "WordCamp Organizer"
    },
    {
      "class": "badge item dashicons badge-speaker dashicons-megaphone",
      "name": "WordCamp Speaker"
    },
    {
      "class": "badge item dashicons badge-wordpress-tv-contributor dashicons-video-alt2",
      "name": "WordPress.tv Contributor"
    }
  ]
}
```

## Self-hosting

This fork runs on Cloudflare Workers. See <a href="https://github.com/web-soudan/wp-profiles-card/blob/main/docs/deployment.md" target="_blank">docs/deployment.md</a> for local development and deployment, and <a href="https://github.com/web-soudan/wp-profiles-card/blob/main/docs/cloudflare-migration-plan.md" target="_blank">docs/cloudflare-migration-plan.md</a> for the architecture behind it.

## Collaborate - Report Issues & Suggestions 💪

This is a fork of <a href="https://github.com/donini/wp-profiles-card" target="_blank">donini/wp-profiles-card</a>, originally built for the WordPress community. If you find a bug in the card itself, please check whether it should be reported <a href="https://github.com/donini/wp-profiles-card/issues" target="_blank">upstream</a> first. Issues specific to this deployment go to <a href="https://github.com/web-soudan/wp-profiles-card/issues" target="_blank">our issue tracker</a>.

## Stay Updated with Our Changelog 📢

Stay up to date with the latest features, fixes, and improvements.
Check out the full changelog <a href="{{SITE_URL}}/changelog">here</a> to see what’s new!
