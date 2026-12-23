# Lockfile Sentry · 003

[English](README.md)

## 一次升级中，哪些改动需要复核？

示例中 `@example/runner` 新增安装脚本，下载来源和完整性值也变了。先核对这三项，再判断能否合并。

[升级前](examples/before.package-lock.json) · [升级后](examples/after.package-lock.json) · [差异算法](src/diff.js) · [差异测试](tests/diff.test.js)

在仓库根目录使用 Node.js 20 或更高版本运行下方命令。工具只读取两份锁文件，无需安装依赖或访问 npm 仓库。

```sh
node src/cli.js examples/before.package-lock.json examples/after.package-lock.json
```

这组输入预期返回 `1`。默认模式下，`0` 表示未发现元数据变化，`1` 表示检测到变化，`2` 表示参数或输入有误。自动化审查可以使用 [英文手册](README.md) 中的 `--fail-on-review` 模式。

---

[全部项目](https://github.com/7w0nder5)　·　[持续集成](https://github.com/7w0nder5/03-lockfile-sentry/actions)
