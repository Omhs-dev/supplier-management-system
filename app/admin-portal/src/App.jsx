import React, { useEffect, useState } from 'react';
import { Table, Button, Card, Typography, message, Modal } from 'antd';
import { SendOutlined, UserOutlined } from '@ant-design/icons';
import axios from 'axios';

const { Title } = Typography;

function App() {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(false);

  // 1. 获取供应商数据 (这里暂时用假数据模拟，因为我们还没有 Vendor 表)
  // 如果你有真实 API，可以用 axios.get('/odata/v4/application/Vendors')
  useEffect(() => {
    setVendors([
      { key: '1', name: 'Fruit GmbH', email: 'vendor1@test.com' },
      { key: '2', name: 'Vegetable KG', email: 'mengxibitan.yu@gmail.com' },
      { key: '3', name: 'Tech Solutions', email: 'info@tech.com' },
    ]);
  }, []);

  // 2. 发送邮件的逻辑
  const handleSendInvite = (record) => {
    Modal.confirm({
      title: '确认发送邀请?',
      content: `我们要发送邮件给 ${record.name} (${record.email}) 吗？`,
      onOk: async () => {
        try {
          // 调用我们在 CAP Service.js 里写的 Action
          // 注意：CAP OData V4 的 Action 调用是 POST 请求
          await axios.post('/odata/v4/application/sendInvite', {
            vendorEmail: record.email,
            vendorName: record.name
          });
          message.success('邮件发送成功！');
        } catch (error) {
          console.error(error);
          message.error('发送失败: ' + (error.response?.data?.error?.message || error.message));
        }
      }
    });
  };

  // 3. 表格列定义
  const columns = [
    {
      title: '供应商名称',
      dataIndex: 'name',
      key: 'name',
      render: (text) => <><UserOutlined /> {text}</>,
    },
    {
      title: '邮箱地址',
      dataIndex: 'email',
      key: 'email',
    },
    {
      title: '操作',
      key: 'action',
      render: (_, record) => (
        <Button 
          type="primary" 
          icon={<SendOutlined />} 
          onClick={() => handleSendInvite(record)}
        >
          发送邀请
        </Button>
      ),
    },
  ];

  return (
    <div style={{ padding: '50px', background: '#f0f2f5', minHeight: '100vh' }}>
      <Card style={{ maxWidth: 1000, margin: '0 auto', borderRadius: '10px', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <Title level={2} style={{ margin: 0 }}>🚀 公司内部管理后台</Title>
          <Button>退出登录</Button>
        </div>
        
        <Table 
          columns={columns} 
          dataSource={vendors} 
          loading={loading}
          pagination={false}
        />
      </Card>
    </div>
  );
}

export default App;