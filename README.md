![任我行 · 把时间留给一起出发的人](docs/images/journey.webp)

<p align="center">
  <strong><a href="https://github.com/otaku-8bit/renwoxing/releases/download/v3.0.6/renwoxing-3.0.6.apk">下载任我行安卓版 · 3.0.6 APK</a></strong>　·　<a href="https://github.com/otaku-8bit/renwoxing/releases/tag/v3.0.6">安装说明</a>
</p>

任我行是一款旅行助手，陪你挑地方、排路线，也帮你记下出发以后的故事。装好就能手动排行程、用准备清单、写日记。真实地点搜索、地图和在线 AI 推荐需要在「个人 → AI 与地图设置」里配置自己的服务密钥。

## 写给正在做计划的你

第一次约会前，我已经在那座城市住了一年，却想了好久也不知道该带她去哪儿。我在地图上来回切，算几点出门、吃完饭走到下一站要多久。想得那么仔细，最后还是忘了买花。

后来她跟我说，我们可以一起商量。那时我才发现，原来她也很期待和我一起计划这一天。

我做了任我行，想帮和我一样容易紧张的人，出门前少一点手忙脚乱。它还不完美。要是你只想好了第一站，也可以先把这份计划发给对方，剩下的路，一起想。

我做的这个工具说实话我自己也不满意，但是这个工具始于我的一段感情之中，现在感情已经结束了，我只想赶紧把这个工具收尾；希望能够给有出行计划的朋友们一些灵感，祝大家在约会当中可以把更多的时间和感

受留给对方，而不是像我一样被不安和局促占据了大量的篇幅，在爱的时候就全力享受当下。

**愿你用心安排的那一天，你自己也玩得很开心。**

## 一个下午可以这样过

<p align="center"><a href="docs/images/start.webp"><img src="docs/images/start.webp" width="32%" alt="首页手账，查看明天的广州行程"></a> <a href="docs/images/plan.webp"><img src="docs/images/plan.webp" width="32%" alt="广州半日行程，查看四个停靠点、步行距离和时间"></a> <a href="docs/images/journal.webp"><img src="docs/images/journal.webp" width="32%" alt="旅行日记，两张照片和一段午后小记"></a></p>

<p align="center"><sub>首页手账　·　行程时间轴　·　旅行日记<br>使用示例数据，点图可放大</sub></p>

**14:00　找个地方坐坐**<br>
从咖啡馆开始。还没想好去哪儿，也可以只告诉助手「周六下午，两个人，想找个安静、能聊天的地方」。有了方向，再把喜欢的地点放进计划。

**15:37　沿路去看个小展**<br>
从咖啡馆到展馆，示例路线步行约 17 分钟。时间轴把路上花的时间和停下来玩的时间分开。想多聊一会儿，就调整停留时间，看看晚饭还赶不赶得上。

**19:22　饭后去江边吹风**<br>
最后一站留给散步。回来后，行程能帮你回看走过的地方。日记里可以只放一张照片，或写下一句只有你们才懂的笑话。

### 出发前，帮你再想一步

| 想到的事 | 在任我行里可以做什么 |
| --- | --- |
| 总怕忘了准备什么 | 打开准备清单，核对入场凭证和随身物品，也可以自己加上「出门前取花」。 |
| 已经买好车票了 | 拍照识别多张票，核对或补全时间和车站。确认录入后，锁定的乘车时段会留给这段路。 |
| 想给对方留个惊喜 | 草稿也能分享。隐藏想保密的地点，选择要不要带上时间和路程，再复制文字或导出图片。 |
| 这回想换种玩法 | 在「个人 → 助手记住了什么」里暂停一条偏好。日记里的只言片语不会自动变成长期偏好。 |

---

## 在本机运行

使用 **Node.js 24** 和 npm。在项目根目录运行以下命令。已有 `.env` 时跳过复制步骤。

```sh
npm ci
cp .env.example .env
npm start
```

打开 [本机应用](http://127.0.0.1:4275)。端口被占用时，可在 `.env` 中修改 `PORT`。

不填密钥也可以体验示例地点、手动编排和日记。真实地点、路线及在线推荐需要在「个人 → AI 与地图设置」中配置相应服务。详见 [助手接入与数据范围](docs/AGENT-SETUP.md)。

<details>
<summary><strong>数据保存在什么地方？</strong></summary>

- 采用示例配置时，Node 服务把数据放在 `.local/data/`。未指定 `DATE_AGENT_DATA_DIR` 时使用项目同级的 `data/`。不同副本请使用独立目录。
- Android 和浏览器本地模式各自使用设备存储。启用在线服务后，涉及查询的内容会发送给所选服务商。
- 分享前请检查预览。不要上传个人预置、密钥、签名文件或包含个人数据的安装包。

</details>

<details>
<summary><strong>测试与 Android 构建</strong></summary>

需要 JDK 21 和 Android SDK 35。在项目根目录执行以下命令。

```sh
npm test
npx vite build
npx cap sync android
```

用 Android Studio 打开 `android/`。签名私钥不随源码分发。[GitHub Releases](https://github.com/otaku-8bit/renwoxing/releases/latest) 提供签名 APK 和 SHA-256 校验文件。

</details>

<details>
<summary><strong>源码目录</strong></summary>

| 目录 | 内容 |
| --- | --- |
| [public](public)、[public-shell](public-shell) | 页面、样式、交互和内置素材 |
| [lib](lib) | 规划、行程状态、跨端存储和助手 |
| [android](android) | Android 工程及本地票面识别 |
| [test](test) | 自动化测试和模拟输入 |
| [docs](docs) | 助手规范、数据边界和页面预览 |

</details>
