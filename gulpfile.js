'use strict';

var fs = require('fs');
var path = require('path');
var gulp = require('gulp');
var $ = require('gulp-load-plugins')();
var sass = require('gulp-sass')(require('sass'));

var metalsmith = require('metalsmith');
var layouts = require('metalsmith-layouts');
var ignore = require('metalsmith-ignore');
var inplace = require('metalsmith-in-place');

var nunjucks = require('nunjucks');
nunjucks.configure('./_resource/_layouts', {
  noCache: true
});

// Gulp Config
var config = {
  jsConcatName: 'app.js',
  dev: true,
  tmp: '.tmphtml',
  resourceDir: '_resource',
  destDir: 'html',
  openDir: 'html',
  autoprefixerBrowsers: [
    '> 2%',
    'ie >= 11'
  ]
};

function copyFavicon() {
  return gulp.src([
    config.resourceDir + '/*.ico'
  ], {allowEmpty: true})
  .pipe(gulp.dest(config.destDir + '/'));
}

async function copyImages() {
  var files = [];
  for await (var src of fs.promises.glob(
    config.resourceDir + '/**/*.{gif,svg,jpg,jpeg,png}'
  )) {
    files.push(src);
  }

  await Promise.all(files.map(async function(src) {
    var dest = path.join(config.destDir, path.relative(config.resourceDir, src));
    await fs.promises.mkdir(path.dirname(dest), {recursive: true});
    await fs.promises.copyFile(src, dest);
  }));
}

function scripts() {
  return gulp.src([
      config.resourceDir + '/common/js/vendor/jquery.js',
      config.resourceDir + '/common/js/vendor/!(jquery.js)*',
      config.resourceDir + '/common/js/app.js'
    ], {
      base: config.resourceDir + '/common/js/',
      allowEmpty: true
    })
    .pipe($.if(!config.dev, $.concat(config.jsConcatName)))
    .pipe($.if(!config.dev, $.uglify({output: {comments: 'some'}})))
    .pipe(gulp.dest(config.destDir + '/common/js/'))
    .pipe($.size({title: 'scripts'}));
}

function stylesMain() {
  return gulp.src([
    config.resourceDir + '/**/*.scss'
  ])
    .pipe(sass({
      outputStyle: 'expanded',
      quietDeps: true,
      silenceDeprecations: [
        'import',
        'slash-div',
        'global-builtin',
        'legacy-js-api',
        'color-functions'
      ]
    }).on('error', sass.logError))
    .pipe($.autoprefixer({
      overrideBrowserslist: config.autoprefixerBrowsers
    }))
    .pipe($.if(!config.dev, $.if('*.css', $.cleanCss())))
    .pipe(gulp.dest(config.destDir))
    .pipe($.size({title: 'css'}));
}

function htmlBuild(callback) {
  metalsmith(__dirname)
    .source(config.resourceDir)
    .destination(config.tmp)
    .use(ignore([
      '_layouts/**/*',
      'common/**/*',
      '**/*.scss'
    ]))
    .use(inplace({
      engine: 'nunjucks'
    }))
    .use(layouts({
      engine: 'nunjucks',
      directory: './_resource/_layouts'
    }))
    .build(function(err) {
      if (err) {
        console.log(err);
        return callback(err);
      }
      return callback();
    });
}

function html() {
  return gulp.src([config.tmp + '/**/*.html'])
    .pipe(gulp.dest(config.destDir))
    .pipe($.size({title: 'html'}));
}

function clean() {
  return Promise.all([
    fs.promises.rm(config.destDir, {recursive: true, force: true}),
    fs.promises.rm(config.tmp, {recursive: true, force: true})
  ]);
}

function setProd(done) {
  config.dev = false;
  done();
}

var scriptsTask = scripts;
var htmlTask = gulp.series(htmlBuild, html);
var buildAssets = gulp.parallel(
  scriptsTask,
  htmlTask,
  copyImages,
  stylesMain,
  copyFavicon
);

function server(done) {
  var browserSync = require('browser-sync').create();
  browserSync.init({
    files: config.destDir + '/**/*',
    notify: false,
    open: 'external',
    host: '127.0.0.1',
    server: {
      baseDir: config.openDir
    }
  }, done);

  gulp.watch([
    config.resourceDir + '/**/*.html',
    '!' + config.resourceDir + '/common/js/**/*'
  ], htmlTask);
  gulp.watch(
    [config.resourceDir + '/**/*.{scss,css}'],
    stylesMain
  );
  gulp.watch(
    [config.resourceDir + '/**/*.js'],
    scriptsTask
  );
  gulp.watch(
    [config.resourceDir + '/**/*.{gif,svg,jpg,jpeg,png}'],
    gulp.series(copyImages, function reloadImages(cb) {
      browserSync.reload();
      cb();
    })
  );
  gulp.watch(
    [config.resourceDir + '/**/*.ico'],
    gulp.series(copyFavicon, function reloadFavicon(cb) {
      browserSync.reload();
      cb();
    })
  );
}

gulp.task('copy:favicon', copyFavicon);
gulp.task('copy:images', copyImages);
gulp.task('images', copyImages);
gulp.task('scripts', scriptsTask);
gulp.task('styles:main', stylesMain);
gulp.task('styles', stylesMain);
gulp.task('htmlBuild', htmlBuild);
gulp.task('html', htmlTask);
gulp.task('clean', clean);
gulp.task('server', gulp.series(buildAssets, server));
gulp.task('default', gulp.series(clean, stylesMain, buildAssets));
gulp.task('build', gulp.series(setProd, clean, stylesMain, buildAssets));
