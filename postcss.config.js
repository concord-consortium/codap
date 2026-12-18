module.exports = {
  plugins: [
    // Dependency CSS reaches PostCSS still nested, and browsers before Chrome 112 / Safari 16.5 drop
    // nested rules. check:bundle-syntax fails the build if any nesting reaches dist.
    require('postcss-nesting'),
    require('autoprefixer')
  ]
}
