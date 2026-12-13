# 第三方代码

## qrcode.js

- 来源：npm 包 `qrcode-generator@1.4.4`
- 作者：Kazuhiko Arase
- 许可：MIT
- 用途：生成「局域网访问」提示里的二维码，只在 Host 侧使用（`lib/qr.js`），不进入浏览器
- 文件名：保存为 `qrcode.cjs`，因为本仓库 `package.json` 声明了 `"type": "module"`，`.js` 会被当作 ESM 加载

原始文件头部的版权声明保留在 `vendor/qrcode.js` 内：

```
QR Code Generator for JavaScript
Copyright (c) 2009 Kazuhiko Arase
URL: http://www.d-project.com/
Licensed under the MIT license:
 http://www.opensource.org/licenses/mit-license.php
```

MIT 许可全文见项目根目录的 [LICENSE](../LICENSE)（本项目同样以 MIT 发布）。
「QR Code」是 DENSO WAVE INCORPORATED 的注册商标。
