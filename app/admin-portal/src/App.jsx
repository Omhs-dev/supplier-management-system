import React, { useEffect, useState } from 'react';
import { Table, Button, Card, Typography, message, Modal, Input, Space, Popconfirm, Form } from 'antd';
import { SendOutlined, UserOutlined, PlusOutlined, MailOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';
import axios from 'axios';

const { Title } = Typography;
const testEMAIL = import.meta.env.VITE_TEST_EMAIL;

function App() {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(false);

  const [inputName, setInputName] = useState('');
  const [inputEmail, setInputEmail] = useState('');

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);

  useEffect(() => {
    setVendors([
      { key: '1', name: 'Fruit GmbH', email: testEMAIL },
      { key: '2', name: 'Vegetable KG', email: testEMAIL },
      { key: '3', name: 'Tech Solutions', email: testEMAIL },
    ]);
  }, []);

  const handleAddVendor = () => {
    if (!inputName || !inputEmail) {
      message.warning('Please enter both Vendor Name and E-Mail!');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(inputEmail)) {
      message.error('Invalid Email format!');
      return;
    }
    const newVendor = {
      key: Date.now().toString(),
      name: inputName,
      email: inputEmail
    };
    setVendors([...vendors, newVendor]);
    setInputName('');
    setInputEmail('');
    message.success('New vendor added to the list!');
  };

  const handleDeleteVendor = (key) => {
    const newVendors = vendors.filter(item => item.key !== key);
    setVendors(newVendors);
    message.success('Vendor deleted successfully');
  };

  const handleSendInvite = (record) => {
    Modal.confirm({
      title: 'Confirm Email Sending',
      content: `Will we send the E-Mail to ${record.name} (${record.email}) ?`,
      onOk: async () => {
        try {
          await axios.post('/odata/v4/vendor/sendInvite', {
            vendorEmail: record.email,
            vendorName: record.name
          });
          message.success('Email sent successfully!');
        } catch (error) {
          console.error(error);
          message.error('Failed to send Email: ' + (error.response?.data?.error?.message || error.message));
        }
      }
    });
  };

  const startEdit = (record) => {
    setEditingVendor({ ...record });
    setIsEditModalOpen(true);
  };

  const saveEdit = () => {
    if (!editingVendor.name || !editingVendor.email) {
        message.warning('Fields cannot be empty');
        return;
    }

    const newVendors = vendors.map(item => {
        if (item.key === editingVendor.key) {
            return editingVendor;
        }
        return item;
    });

    setVendors(newVendors);
    setIsEditModalOpen(false);
    message.success('Vendor updated successfully!');
  };

  const columns = [
    {
      title: 'Vendor Name',
      dataIndex: 'name',
      key: 'name',
      render: (text) => <><UserOutlined /> {text}</>,
    },
    {
      title: 'E-Mail Address',
      dataIndex: 'email',
      key: 'email',
    },
    {
      title: 'Operation',
      key: 'action',
      render: (_, record) => (
        <Space size="small">
          <Button 
            type="primary" 
            size="small"
            icon={<SendOutlined />} 
            onClick={() => handleSendInvite(record)}
          >
            Send
          </Button>
          <Button
            type="default"
            size="small"
            icon={<EditOutlined />}
            onClick={() => startEdit(record)}
          >
            Edit
          </Button>

          <Popconfirm
            title="Delete vendor"
            description=""
            onConfirm={() => handleDeleteVendor(record.key)}
            okText="Yes"
            cancelText="No"
          >
            <Button 
                danger 
                size="small"
                icon={<DeleteOutlined />}
            >
                Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ 
      width: '100vw', height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', 
      backgroundImage: 'url("https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=2070&auto=format&fit=crop")',
      backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', margin: 0, padding: 0
    }}>
      <Card 
        style={{ width: '100%', maxWidth: '1000px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.95)', boxShadow: '0 8px 32px rgba(0, 0, 0, 0.1)' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <Title level={3} style={{ margin: 0, color: '#1890ff' }}>Supplier Management System</Title>
          <Button type="default" danger>Exit</Button>
        </div>

        <div style={{ background: '#f9f9f9', padding: '16px', borderRadius: '8px', marginBottom: '20px', border: '1px solid #eee' }}>
            <Space style={{ width: '100%', justifyContent: 'space-between' }} align="center">
                <Space>
                    <span style={{ fontWeight: 'bold' }}>Add New:</span>
                    <Input placeholder="Vendor Name" prefix={<UserOutlined />} value={inputName} onChange={(e) => setInputName(e.target.value)} style={{ width: 200 }} />
                    <Input placeholder="E-Mail Address" prefix={<MailOutlined />} value={inputEmail} onChange={(e) => setInputEmail(e.target.value)} style={{ width: 250 }} />
                </Space>
                <Button type="primary" icon={<PlusOutlined />} onClick={handleAddVendor} style={{ background: '#52c41a', borderColor: '#52c41a' }}>Add to List</Button>
            </Space>
        </div>
        
        <Table columns={columns} dataSource={vendors} loading={loading} pagination={false} rowKey="key" />
      </Card>

      <Modal 
        title="Edit Vendor Information" 
        open={isEditModalOpen} 
        onOk={saveEdit} 
        onCancel={() => setIsEditModalOpen(false)}
        okText="Save Changes"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginTop: '20px' }}>
            <div>
                <Typography.Text strong>Vendor Name:</Typography.Text>
                <Input 
                    prefix={<UserOutlined />} 
                    value={editingVendor?.name} 
                    onChange={(e) => setEditingVendor({ ...editingVendor, name: e.target.value })} 
                />
            </div>

            <div>
                <Typography.Text strong>E-Mail Address:</Typography.Text>
                <Input 
                    prefix={<MailOutlined />} 
                    value={editingVendor?.email} 
                    onChange={(e) => setEditingVendor({ ...editingVendor, email: e.target.value })} 
                />
            </div>
        </div>
      </Modal>

    </div>
  );
}

export default App;