# 上传到 GitHub 的步骤

这台电脑目前没装 `git`，所以下面给两条路，任选。

## 路线一：网页上传（不用装任何软件）

1. 打开 https://github.com/new ，仓库名填 `dsh-voice-duplex`，选 Public 或 Private，不要勾选初始化 README
2. 创建后点「uploading an existing file」
3. 把本文件夹里的这些**文件和文件夹**拖进去：
   ```
   client.js
   cordis.patch.yml
   index.js
   package.json
   README.md
   INSTALL.md
   LICENSE
   .gitignore
   dist/
   docs/
   ```
4. 提交信息写 `init: dsh voice duplex plugin`，点 Commit changes

注意：`.gitignore` 以点开头，Windows 资源管理器可能看不到，上传时可以先把「显示隐藏文件」打开，或者不传也无所谓（里面只有 node_modules 之类的忽略规则）。

## 路线二：装 Git 后用命令行

1. 安装 Git for Windows：https://git-scm.com/download/win
2. 打开 PowerShell，执行：
   ```powershell
   cd "$env:USERPROFILE\Desktop\dsh-voice-duplex"
   git init
   git add -A
   git commit -m "init: dsh voice duplex plugin"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/dsh-voice-duplex.git
   git push -u origin main
   ```

## 关于包名

当前 `package.json` 的 `name` 是 `@local/dsh-voice-duplex`，这是本地占位名。

- **只是放 GitHub 上给人下载安装**：不用改，别人克隆后 `plugin_manager install_bundle <目录>` 就能装
- **要发布到 npm**：必须改成你自己作用域下的包名，例如 `@你的名字/dsh-voice-duplex`，并且把 `client.js` 第一行的 `id: '@local/dsh-voice-duplex'` 改成同一串，否则客户端模块加载不到

## 发 npm（可选）

```powershell
npm login
npm publish --access public
```

发布后别人直接：
```
plugin_manager install_bundle @你的名字/dsh-voice-duplex
```
