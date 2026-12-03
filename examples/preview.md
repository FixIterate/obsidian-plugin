# Markdown 与图表预览

这是普通正文，包含 **重点信息**、[Obsidian 官方文档](https://obsidian.md/help)、`order_id`、==高亮==，以及提及 @张三、@李四。邮箱 `user@example.com` 和代码中的 `@张三` 应保持原样。

## 表格与代码

| 组件 | 职责 | 配置示例 |
| --- | --- | --- |
| API Gateway | 验证权限并转发请求 | `request_timeout_ms` |
| Order Service | 创建订单并发布事件 | `order.events.created` |
| Consumer | 消费消息并更新下游服务 | `consumer_group` |

> 图表随窗格宽度适配；超宽图可以通过内置按钮查看细节。

```go
func CreateOrder(ctx context.Context, order Order) error {
    return repository.Save(ctx, order)
}
```

## 横向流程图

```mermaid
flowchart LR
 A[客户提交请求] --> B[API 网关验证权限] --> C[订单服务处理业务] --> D[MySQL 持久化记录] --> E[消息队列通知] --> F[下游服务更新索引]
```

## 纵向流程图

```mermaid
flowchart TD
 A[请求入口] --> B{权限验证}
 B -->|通过| C[处理业务]
 B -->|失败| D[返回错误]
```

## 时序图

```mermaid
sequenceDiagram
 participant C as 客户端
 participant A as API 服务
 participant D as 数据库
 C->>A: 提交订单请求
 A->>D: 写入订单
 D-->>A: 返回记录
 A-->>C: 返回结果
```

## 类图

```mermaid
classDiagram
 class Order {
 +String id
 +create()
 }
 class Item
 Order "1" --> "many" Item
```

## 状态图

```mermaid
stateDiagram-v2
 [*] --> Pending
 Pending --> Paid
 Paid --> Shipped
 Shipped --> [*]
```

## 饼图

```mermaid
pie title 请求分布
 "成功" : 85
 "失败" : 15
```

## 甘特图

```mermaid
gantt
 title 发布计划
 dateFormat YYYY-MM-DD
 section 准备
 实现 :a1, 2026-12-01, 3d
 验证 :after a1, 2d
```
