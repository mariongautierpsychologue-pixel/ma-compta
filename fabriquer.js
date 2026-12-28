// Fabrique « Ma compta.app » pour les deux types de Mac : node fabriquer.js
import('@electron/packager').then(async ({ packager }) => {
  const r = await packager({ dir: __dirname, out: 'dist', overwrite: true, platform: 'darwin', arch: process.argv.slice(2).length ? process.argv.slice(2) : ['arm64', 'x64'], name: 'Ma compta', appBundleId: 'fr.macompta.app', appVersion: require('./package.json').version, icon: 'icone.icns', appCategoryType: 'public.app-category.finance', prune: true, ignore: [/^\/test/, /^\/dist/, /\.zip$/, /mes-donnees/, /^\/fabriquer/, /^\/publier/, /^\/maj\//, /^\/\.git/, /README/, /package-lock/], extendInfo: { CFBundleDevelopmentRegion: 'fr', CFBundleLocalizations: ['fr'] } })
  console.log(r.join('\n'))
}).catch(e => { console.error(e); process.exit(1) })
