'use strict'

const { execSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const Dotenv = require('dotenv-webpack')
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const HtmlWebpackPlugin = require('html-webpack-plugin')
const { CleanWebpackPlugin } = require('clean-webpack-plugin')
const ESLintPlugin = require('eslint-webpack-plugin')
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin')
const LicensePlugin = require('webpack-license-plugin')
// keep these file names in sync with src/components/about-dialog/about-dialog-constants.ts
const { ossLibrariesJson, thirdPartyNoticesMarkdown } = require('./scripts/oss-licenses')
const { partnerSettingsManifestJson } = require('./scripts/partner-settings-manifest')
const ts = require('typescript')
const webpack = require('webpack')

const TSCONFIG_PATH = path.resolve(__dirname, 'tsconfig.json')

// swc-loader doesn't read tsconfig.json, and defaults to ES5 if no target is specified. Our
// support floor (Chrome 103, Safari/iOS 15.4) handles ES2022 syntax natively, so that default
// is bloat downloaded by every user and benefiting none of them. Rather than hard-coding a
// second target that can drift from tsconfig's, derive it from tsconfig.json. Note that
// TSCONFIG_PATH is also listed in `cache.buildDependencies` below, so that changing the target
// invalidates the persistent cache. `ts.readConfigFile()` is used instead of `require()`
// because tsconfig.json contains comments.
function swcTargetFromTsConfig() {
  const { config, error } = ts.readConfigFile(TSCONFIG_PATH, ts.sys.readFile)
  if (error) {
    throw new Error(`Unable to read ${TSCONFIG_PATH}: ${ts.flattenDiagnosticMessageText(error.messageText, ' ')}`)
  }
  // fail loudly rather than silently falling back to swc's ES5 default
  const tsTarget = config?.compilerOptions?.target
  if (!tsTarget) {
    throw new Error(`No compilerOptions.target in ${TSCONFIG_PATH}; swc-loader would fall back to ES5`)
  }
  // tsconfig targets are case-insensitive; swc targets are lower case
  const target = String(tsTarget).toLowerCase()
  if (!/^es(20\d\d|next)$/.test(target)) {
    throw new Error(`Unsupported tsconfig.json compilerOptions.target for swc-loader: ${tsTarget}`)
  }
  return target
}

// DEPLOY_PATH is set by the s3-deploy-action its value will be:
// `branch/[branch-name]/` or `version/[tag-name]/`
// See the following documentation for more detail:
//   https://github.com/concord-consortium/s3-deploy-action/blob/main/README.md#top-branch-example
const DEPLOY_PATH = process.env.DEPLOY_PATH

// The Rollbar snippet is inserted into index.html so that Rollbar can catch errors that occur
// before the main bundle runs. The package's `exports` field doesn't expose the snippet, so it is
// read by path rather than with `require.resolve()`.
const ROLLBAR_SNIPPET_PATH = path.join(__dirname, 'node_modules/rollbar/dist/rollbar.snippet.js')
// Decides whether Rollbar is on for a page. It is inlined so that it runs before the main bundle too.
const ROLLBAR_SETTINGS_PATH = path.join(__dirname, 'src/lib/rollbar/rollbar-settings.js')
const { name: packageName, version } = require('./package.json')
const { buildNumber } = require('./build_number.json')

// Rollbar links (source-mapped) stack trace files to GitHub. For this it needs two values:
// - the code version (`rollbarCodeVersion`), which must be the git commit SHA, to pick the commit
// - `server.root` (`rollbarServerRoot`), the prefix of the file names in the source maps, which it
//   strips to get the path in the repo. The Rollbar project's Project Root setting is `v3/` while
//   production runs a build from before the app moved to the repo root, so links from newer builds
//   (main, staging, beta) point at the wrong path until it is cleared

// GITHUB_SHA is set in CI; since the v3 workflow only runs on `push`, it is the pushed commit
// (not a pull request merge commit).
function gitCommitSha() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA
  try {
    return execSync('git rev-parse HEAD', { cwd: __dirname, encoding: 'utf8', stdio: 'pipe' }).trim()
  } catch {
    return 'unknown'
  }
}

const indexHtmlTemplateParameters = {
  rollbarSnippet: fs.readFileSync(ROLLBAR_SNIPPET_PATH, { encoding: 'utf8' }).trim(),
  rollbarSettingsScript: fs.readFileSync(ROLLBAR_SETTINGS_PATH, { encoding: 'utf8' }).trim(),
  rollbarCodeVersion: gitCommitSha(),
  // source map file names start with `webpack://[namespace]/./`; the namespace defaults to the package name
  rollbarServerRoot: `webpack://${packageName}/./`,
  codapVersion: version,
  codapBuildNumber: buildNumber
}

const CACHE_DIRECTORY = '.cache'

module.exports = (env, argv) => {
  const devMode = argv.mode !== 'production'

  const webpackPlugins = [
    new Dotenv(),
    new MiniCssExtractPlugin({
      filename: devMode ? 'assets/[name].css' : 'assets/[name].[contenthash].css',
    }),
    new HtmlWebpackPlugin({
      filename: 'index.html',
      template: 'src/index.html',
      favicon: 'src/public/favicon.ico',
      templateParameters: indexHtmlTemplateParameters,
      chunks: ['main'],
    }),
    // the mock partner LMS page; see docs/partner-settings.md
    new HtmlWebpackPlugin({
      filename: 'partner-lms-demo.html',
      template: 'src/partner-lms-demo/partner-lms-demo.html',
      favicon: 'src/public/favicon.ico',
      chunks: ['partner-lms-demo'],
    }),
    // the partner config authoring page; see docs/partner-settings.md
    new HtmlWebpackPlugin({
      filename: 'partner-config.html',
      template: 'src/partner-config/partner-config.html',
      favicon: 'src/public/favicon.ico',
      chunks: ['partner-config'],
    }),
    ...(DEPLOY_PATH ? [new HtmlWebpackPlugin({
      filename: "index-top.html",
      template: "src/index.html",
      favicon: "src/public/favicon.ico",
      templateParameters: indexHtmlTemplateParameters,
      publicPath: DEPLOY_PATH,
      chunks: ['main'],
    }), new HtmlWebpackPlugin({
      // released one folder below the top level, in partner-lms-demo/ and partner-lms-demo-staging/
      filename: 'partner-lms-demo-top.html',
      template: 'src/partner-lms-demo/partner-lms-demo.html',
      favicon: 'src/public/favicon.ico',
      publicPath: `../${DEPLOY_PATH}`,
      chunks: ['partner-lms-demo'],
    }), new HtmlWebpackPlugin({
      // released one folder below the top level, in partner-config/ and partner-config-staging/
      filename: 'partner-config-top.html',
      template: 'src/partner-config/partner-config.html',
      favicon: 'src/public/favicon.ico',
      publicPath: `../${DEPLOY_PATH}`,
      chunks: ['partner-config'],
    })] : []),
    // Test harness for embedded mode - only included in dev builds
    ...(devMode ? [new HtmlWebpackPlugin({
      filename: 'embedded-mode-harness.html',
      template: 'src/test-harness/embedded-mode-harness.html',
      inject: false,  // Don't inject the main CODAP bundle
    })] : []),
    new CleanWebpackPlugin(),
    // Lists the third-party packages in the bundle, with their licenses, for the About dialog
    new LicensePlugin({
      additionalFiles: {
        'oss-libraries.json': ossLibrariesJson,
        'THIRD-PARTY-NOTICES.md': thirdPartyNoticesMarkdown,
        // CODAP's own license, which the About dialog links to. The .txt extension makes browsers display it.
        'LICENSE.txt': () => fs.readFileSync(path.join(__dirname, 'LICENSE'), 'utf8'),
      },
      // CODAP's own code is in the bundle too, but it isn't a third-party library
      excludedPackageTest: (name) => name === packageName,
      includeNoticeText: true,
      // the Rollbar snippet is inlined into index.html by file path, so it isn't in the module graph
      includePackages: () => [path.join(__dirname, 'node_modules/rollbar')],
      licenseOverrides: {
        // no license field or file; the README includes the MIT license text
        '@nedb/binary-search-tree@2.1.5': 'MIT',
      },
      // replenishDefaultLicenseTexts is off so builds don't use the network; packages that don't ship a
      // license file get a generic license text from scripts/oss-licenses.js instead
    }),
    // partner-settings.json lists the partner settings and config versions this build accepts, for
    // the partner config authoring page; see docs/partner-settings.md
    {
      apply(compiler) {
        compiler.hooks.thisCompilation.tap('PartnerSettingsManifest', compilation => {
          compilation.hooks.processAssets.tap(
            { name: 'PartnerSettingsManifest', stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
            () => compilation.emitAsset('partner-settings.json',
              new webpack.sources.RawSource(partnerSettingsManifestJson()))
          )
        })
      }
    },
    // webpack-license-plugin always writes oss-licenses.json, but nothing uses it, so don't deploy it.
    // The plugin writes its files at the ANALYSE stage, so this removes it just after.
    {
      apply(compiler) {
        compiler.hooks.thisCompilation.tap('RemoveOssLicensesJson', compilation => {
          compilation.hooks.processAssets.tap(
            { name: 'RemoveOssLicensesJson', stage: webpack.Compilation.PROCESS_ASSETS_STAGE_ANALYSE + 1 },
            () => compilation.deleteAsset('oss-licenses.json')
          )
        })
      }
    },
  ]
  if (devMode && !process.env.SKIP_ESLINT) {
    // `build` script runs eslint independently in production mode,
    // so we don't need to run it again as part of the webpack build
    webpackPlugins.push(new ESLintPlugin({
      cacheLocation: path.resolve(__dirname, `${CACHE_DIRECTORY}/eslint-webpack-plugin/.eslintcache`),
      configType: 'flat',
      extensions: ['ts', 'tsx', 'js', 'jsx'],
      lintDirtyModulesOnly: true
    }))
  }
  if (!process.env.CODE_COVERAGE) {
    webpackPlugins.push(new ForkTsCheckerWebpackPlugin({ typescript: { memoryLimit: 3072 } }))
  }

  return {
    context: __dirname, // to automatically find tsconfig.json
    devServer: {
      allowedHosts: 'all',
      static: 'dist',
      hot: true,
      server: {
        type: 'https',
        options: {
          key: path.resolve(os.homedir(), '.localhost-ssl/localhost.key'),
          cert: path.resolve(os.homedir(), '.localhost-ssl/localhost.pem')
        }
      },
      client: {
        overlay: {
          errors: true,
          warnings: false,
          // Filter out the benign "ResizeObserver loop completed with undelivered
          // notifications" warning Chrome dispatches as a runtime error. The
          // browser silently recovers next frame, so it shouldn't block the dev UI.
          runtimeErrors: (error) => {
            const message = error instanceof Error ? error.message : String(error ?? "")
            return !message.startsWith("ResizeObserver loop")
          },
        },
      }
    },
    devtool: devMode ? 'eval-cheap-module-source-map' : 'source-map',
    entry: {
      main: './src/index.tsx',
      'partner-lms-demo': './src/partner-lms-demo/partner-lms-demo.ts',
      'partner-config': './src/partner-config/partner-config.tsx',
    },
    mode: 'development',
    output: {
      path: path.resolve(__dirname, 'dist'),
      // the release notes' asset sizes look for CODAP's script and lazy chunks as index.<hash>.js
      filename: ({ chunk }) =>
        chunk?.name === 'main' ? 'assets/index.[contenthash].js' : 'assets/[name].[contenthash].js',
      chunkFilename: 'assets/index.[contenthash].js',
    },
    snapshot: {
      // When computing the cache, use the hash if the timestamp is different
      // In the Cypress github actions job, the timestamps are changing
      module: { timestamp: true, hash: true},
      resolve: { timestamp: true, hash: true},
    },
    cache: {
      buildDependencies: {
        // tsconfig.json is a build dependency because swc-loader's target is derived from it
        config: [__filename, TSCONFIG_PATH],
      },
      cacheDirectory: path.resolve(__dirname, `${CACHE_DIRECTORY}/webpack`),
      type: 'filesystem',
    },
    performance: { hints: false },
    optimization: devMode ? {
      removeAvailableModules: false,
      removeEmptyChunks: false,
      splitChunks: false,
    } : {},
    module: {
      rules: [
        {
          test: /.(ts|tsx)$/,
          include: path.resolve(__dirname, "src"),
          use: process.env.CODE_COVERAGE ? { loader: "ts-loader" } : {
            loader: "swc-loader",
            options: {
              jsc: {
                target: swcTargetFromTsConfig(),
                parser: {
                  syntax: "typescript",
                  decorators: true,
                  tsx: true,
                  dynamicImport: false,
                },
                transform: {
                  react: {
                    runtime: "automatic"
                  }
                }
              },
            },
          },
        },
        // Dependencies are bundled as published, except react-aria's, whose class static blocks
        // (ES2022) don't parse before Safari 16.4. iPads that can't update past iPadOS 15 would get
        // stuck on the splash screen, so compile them down to ES2021, which has no static blocks.
        // check:bundle-syntax fails the build if static blocks reach the bundle from anywhere else.
        {
          test: /\.m?js$/,
          include: /node_modules[\\/](react-aria|react-aria-components|react-stately|@react-aria|@react-stately)[\\/]/,
          use: {
            loader: "swc-loader",
            options: { jsc: { target: "es2021", parser: { syntax: "ecmascript" } } },
          },
        },
        // This code coverage instrumentation should only be added when needed. It makes
        // the code larger and slower
        process.env.CODE_COVERAGE ? {
          test: /\.[tj]sx?$/,
          loader: '@jsdevtools/coverage-istanbul-loader',
          options: { esModules: true },
          enforce: 'post',
          exclude: path.join(__dirname, 'node_modules'),
        } : {},
        {
          test: /\.json5$/,
          loader: 'json5-loader'
        },
        {
          test: /\.(sa|sc|le|c)ss$/i,
          use: [
            devMode ? 'style-loader' : MiniCssExtractPlugin.loader,
            {
              loader: 'css-loader',
              options: {
                modules: {
                  // required for :import from scss files
                  // cf. https://github.com/webpack-contrib/css-loader#separating-interoperable-css-only-and-css-module-features
                  // v6 changed from `compileType` to `mode`
                  mode: 'icss',
                  namedExport: false
                }
              }
            },
            'postcss-loader',
            'sass-loader',
          ]
        },
        {
          test: /\.(csv)$/,
          type: 'asset/resource',
          generator: {
            filename: 'assets/data/[name].[contenthash:6][ext]'
          }
        },
        {
          test: /\.(eot|otf|ttf|woff|woff2)$/,
          type: 'asset/resource',
          generator: {
            filename: 'assets/fonts/[name].[contenthash:6][ext]'
          }
        },
        {
          test: /\.(gif|png)$/,
          type: 'asset',
          generator: {
            filename: 'assets/images/[name].[contenthash:6][ext]'
          }
        },
        { // disable svgo optimization for files ending in .nosvgr.svg. These icons are for CFM
          test: /\.nosvgr\.svg$/i,
          include: path.resolve(__dirname, 'src/assets/plugins'),
          type: 'asset/resource',
          generator: {
            filename: 'assets/plugins/[name].[contenthash:6][ext]'
          }
        },
        { // disable svgo optimization for files ending in .nosvgo.svg
          test: /\.nosvgo\.svg$/i,
          loader: '@svgr/webpack',
          options: {
            svgo: false
          }
        },
        {
          test: /\.nosvgr\.svg$/i,
          exclude: path.resolve(__dirname, 'src/assets/plugins'),
          type: 'asset/resource',
          generator: {
            filename: 'assets/cfm/[name].[contenthash:6][ext]'
          }
        },
        {
          test: /\.svg$/i,
          exclude: /\.nosvg[or]\.svg$/i,
          oneOf: [
            {
              // Do not apply SVGR import in CSS files.
              issuer: /\.(css|scss|less)$/,
              type: 'asset',
              generator: {
                filename: 'assets/images/[name].[contenthash:6][ext]'
              }
            },
            {
              issuer: /\.tsx?$/,
              loader: '@svgr/webpack',
              options: {
                svgoConfig: {
                  plugins: [
                    {
                      // cf. https://github.com/svg/svgo/releases/tag/v2.4.0
                      name: 'preset-default',
                      params: {
                        overrides: {
                          // don't minify "id"s (i.e. turn randomly-generated unique ids into "a", "b", ...)
                          // https://github.com/svg/svgo/blob/master/plugins/cleanupIDs.js
                          cleanupIds: { minify: false },
                          // leave <line>s, <rect>s and <circle>s alone
                          // https://github.com/svg/svgo/blob/master/plugins/convertShapeToPath.js
                          convertShapeToPath: false,
                          // leave "stroke"s and "fill"s alone
                          // https://github.com/svg/svgo/blob/master/plugins/removeUnknownsAndDefaults.js
                          removeUnknownsAndDefaults: { defaultAttrs: false },
                        }
                      }
                    }
                  ]
                }
              }
            }
          ]
        },
        {
          test: /@concord-consortium\/cloud-file-manager\/dist\/css\/app\.css$/,
          loader: require.resolve('string-replace-loader'),
          options: {
            multiple: [
              { // disable `body` styles
                search: "}body{",
                replace: "}#CC-disable-body-styles{",
                strict: true  // fail build if replacement not performed
              }
            ]
          }
        }
      ]
    },
    resolve: {
      alias: {
        'mobx-state-tree': '@concord-consortium/mobx-state-tree'
      },
      extensions: [ '.ts', '.tsx', '.js', '.json5' ],
      fallback: {
        // required for react-data-grid/React 17
        // cf. https://github.com/adazzle/react-data-grid/issues/2787#issuecomment-1071978035
        'react/jsx-runtime': 'react/jsx-runtime.js',
        'react/jsx-dev-runtime': 'react/jsx-dev-runtime.js',
      },
    },
    plugins: webpackPlugins,
    watchOptions: {
      // for some systems, watching many files can result in a lot of CPU or memory usage
      // https://webpack.js.org/configuration/watch/#watchoptionsignored
      // don't use this pattern, if you have a monorepo with linked packages
      ignored: /node_modules/,
    }
  }
}
