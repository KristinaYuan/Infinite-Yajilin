# 部署到 GitHub Pages

目标站点为 [Infinite Yajilin](https://kristinayuan.github.io/infinite-yajilin/)。

1. 在 GitHub 上打开 `KristinaYuan/infinite-yajilin` 的 **Settings → Pages → Build and deployment**，将 **Source** 选为 **GitHub Actions**。 [GitHub 的发布源设置说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow)
2. 将源码和 [Pages 工作流](.github/workflows/pages.yml) 推送到 `main` 分支，触发构建和发布。之后推送到 `main` 也会自动发布。
3. 如需手动发布，在 **Actions** 中打开 **Deploy Infinite Yajilin to GitHub Pages**，选择 **Run workflow**，分支选 `main`。

工作流先安装依赖、运行测试，再构建并发布 `dist/`。浏览器生成题目所需的 Web Worker 和 WebAssembly 会随站点一起发布。

发布成功后，可以从 **Settings → Pages** 或工作流的发布任务打开站点。在网页上按一次 **Generate**，即可确认出题功能正常。
