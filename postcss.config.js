module.exports = {
  plugins: [
    // Flattens native CSS nesting, which Chrome before 112, Safari before 16.5 and Firefox before 117
    // ignore. Sass flattens our .scss files, but CSS imported from dependencies (react-data-grid's
    // styles.css) passes through Sass still nested. check:bundle-syntax fails the build if any reaches dist.
    require('postcss-nesting'),
    require('autoprefixer')
  ]
}
