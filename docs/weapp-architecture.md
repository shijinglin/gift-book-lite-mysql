# 电子礼簿微信小程序架构设计

## 页面与组件
- `pages/index/index`：唯一业务页面，包含事项切换、礼金录入表单、礼簿展示、统计及设置面板等 UI。通过一系列布尔状态控制自制弹窗，避免多页面跳转。
- 自定义弹窗通过 `<view wx:if>` + 蒙层实现，包括事项表单、礼金表单、礼金详情、设置、统计、密码确认等模块。

## 数据层
- `utils/constants.js`：存放常量（支付方式、主题、默认字体、默认设置等）。
- `utils/utils.js`：工具方法，覆盖金额格式化、日期格式化、中文大写转换、主题规范化、字体配置约束以及弱哈希实现。
- `utils/storage.js`：封装 `wx.getStorage`/`wx.setStorage`，提供 `EventStore`、`GiftStore`、`SettingStore`、`SessionStore` 四类接口，确保读写解耦并集中管理版本。

## 状态管理
- 页面 `data` 中维护核心状态：
  - `events`、`selectedEventId`、`currentEvent`、`unlockedEvents`
  - `gifts`、`filteredGifts`、`giftDetail`
  - `filters`（搜索、收款方式、排序）
  - `stats`、`paymentStats`
  - `modals`（eventForm、giftForm、settings、stats、password 等开关与表单数据）
  - `ui`（主题、背景图、loading 标记、最近高亮礼金 ID）
- 所有写操作结束后调用 `recomputeDerivedState()` 以重算礼簿展示、统计数据以及主题样式。

## 功能映射
| Web 版功能                     | 小程序实现                                                         |
|--------------------------------|--------------------------------------------------------------------|
| IndexedDB 存储                | 本地 `wx.getStorageSync` + 命名空间封装                            |
| `crypto.subtle` SHA-256       | 自实现 `simpleHash`，用于本地密码校验                              |
| Swiper 虚拟长列表             | 使用 `scroll-view` 加自适应列宽的礼簿卡片                          |
| 模态框 (Bootstrap modal)      | 自定义遮罩弹窗，`wx:if` 控制显示，表单元素来自小程序基础组件       |
| 背景/字体设置                 | 映射为 `settings` 面板，可选本地图像（`wx.chooseImage` + Base64） |
| Excel/PDF 导出                | 预留操作，调用 `wx.showToast`，提示需云函数/第三方能力             |
| 统计弹窗                      | 独立遮罩窗口展示总人数/金额及各支付方式汇总                        |
| 密码弹窗                      | 自制密码输入框 + Promise 机制，复用原有访问控制逻辑                |

## 交互流程
1. **初始化**：`onLoad` -> `storage.init()` -> 加载事项、礼金、设置、解锁缓存 -> 首个事项自动解锁或请求密码。
2. **事项切换**：若有密码但未解锁 -> 弹密码框 -> 校验成功写入 `SessionStore` 并加载对应礼金/设置。
3. **礼金 CRUD**：表单校验 + `GiftStore` 写入，完成后刷新列表并滚动到最新项。
4. **统计/设置**：独立模块修改状态，保存时写回 `SettingStore` 并触发重新计算。
5. **导入背景**：使用 `wx.chooseImage` 读取文件为 Base64，持久化到设置中并同步到 UI。

## 待测试要点
- 事项密码流程是否在真机/模拟器中正常交互。
- 大量礼金记录下滚动性能是否满足需求，需要时可引入分页。
- 自制哈希函数仅适合本地弱防护，如需真安全需改云函数 + 正式加密库。

