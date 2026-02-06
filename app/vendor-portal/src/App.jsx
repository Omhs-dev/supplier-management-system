import React, { useState } from 'react';
import { 
  Card, Button, Form, Input, Upload, Typography, Select,
  Space, Table, message, Steps, DatePicker, Result, Divider 
} from 'antd';
import { 
  UploadOutlined, PlusOutlined, DeleteOutlined, 
  CloudUploadOutlined, SafetyCertificateOutlined, 
  UserOutlined, LockOutlined, MailOutlined 
} from '@ant-design/icons';
import axios from 'axios';

const { Title, Text } = Typography;
const { Step } = Steps;
const { Option } = Select; // ✅

function App() {
  const [isVerified, setIsVerified] = useState(false);
  const [verifiedVendorName, setVerifiedVendorName] = useState('');
  const [currentStep, setCurrentStep] = useState(0);
  const [fileList, setFileList] = useState([]);
  const [items, setItems] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [form] = Form.useForm();
  const [loginForm] = Form.useForm();

  const handleVerify = async (values) => {
    const hide = message.loading('Verifying...', 0);
    try {
      const res = await axios.post('/odata/v4/vendor/verifyAccessCode', {
        email: values.email, code: values.code
      });

      const result = JSON.parse(res.data.value);

      if (result.valid) {
        hide();
        message.success(`Welcome, ${result.vendorName}!`);
        setVerifiedVendorName(result.vendorName);
        setIsVerified(true);
        
        form.setFieldsValue({ vendorName: result.vendorName });
      } else {
        hide();
        message.error('Verification failed.');
      }
    } catch (error) {
      hide();
      message.error('System Error');
    }
  };

  const handleFileChange = (info) => {
     let newFileList = [...info.fileList];
     newFileList = newFileList.slice(-1);
     if (newFileList.length > 0 && newFileList[0].originFileObj) {
        const file = newFileList[0].originFileObj;
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
             const base64Content = reader.result.split(',')[1]; 
             file.base64Content = base64Content;
        };
     }
     setFileList(newFileList);
  };

  const handleAddItem = () => {
    setItems([...items, { key: Date.now(), goodsName: '', quantity: 1, unit: 'PC' }]);
  };
  const handleDeleteItem = (key) => setItems(items.filter(item => item.key !== key));
  const handleItemChange = (key, field, value) => {
    setItems(items.map(item => item.key === key ? { ...item, [field]: value } : item));
  };

  const handleSubmit = async () => {
      try {
        const values = await form.validateFields();
        if (fileList.length === 0) return message.error('Please upload PDF!');
        if (items.length === 0) return message.error('Add items!');
        setUploading(true);
        const file = fileList[0];
        const payload = {
            vendorName: verifiedVendorName,
            submissionDate: new Date().toISOString(),
            userTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            fileName: file.name,
            mediaType: file.type || 'application/pdf',
            content: file.originFileObj.base64Content,
            items: items.map(item => ({
                goodsName: item.goodsName,
                quantity: Number(item.quantity),
                unit: item.unit
            }))
        };
        await axios.post('/odata/v4/vendor/Submissions', payload);
        setCurrentStep(2);
      } catch (e) { message.error(e.message); } finally { setUploading(false); }
  };

  const columns = [
    { title: 'Goods Name', dataIndex: 'goodsName', render: (text, record) => <Input value={text} onChange={e => handleItemChange(record.key, 'goodsName', e.target.value)} /> },
    { title: 'Quantity', dataIndex: 'quantity', width: 100, render: (text, record) => <Input type="number" value={text} onChange={e => handleItemChange(record.key, 'quantity', e.target.value)} /> },
    { 
      title: 'Unit', 
      dataIndex: 'unit', 
      width: 120, 
      render: (text, record) => (
        <Select value={text} style={{ width: '100%' }} onChange={value => handleItemChange(record.key, 'unit', value)}>
            <Option value="PC">PC</Option>
            <Option value="KG">KG</Option>
            <Option value="Box">Box</Option>
            <Option value="Set">Set</Option>
            <Option value="L">L</Option>
        </Select>
      ) 
    },
    { title: 'Action', width: 60, render: (_, record) => <Button danger icon={<DeleteOutlined />} onClick={() => handleDeleteItem(record.key)} /> },
  ];

  if (!isVerified) {
     return (
        <div style={{ height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#f0f2f5' }}>
            <Card style={{ width: 400 }}>
                <Title level={3} style={{textAlign: 'center'}}>Security Check</Title>
                <Form form={loginForm} onFinish={handleVerify} layout="vertical">
                    <Form.Item name="email" rules={[{ required: true }]}><Input prefix={<MailOutlined />} placeholder="Email" /></Form.Item>
                    <Form.Item name="code" rules={[{ required: true }]}><Input.Password prefix={<LockOutlined />} placeholder="Code" /></Form.Item>
                    <Button type="primary" htmlType="submit" block>Verify</Button>
                </Form>
            </Card>
        </div>
     );
  }

  return (
    <div style={{ padding: '40px 20px', background: '#f0f2f5', minHeight: '100vh' }}>
      <Card style={{ maxWidth: 800, margin: '0 auto' }}>
        <Title level={2} style={{textAlign: 'center'}}>Upload Portal</Title>
        <Steps current={currentStep} style={{ marginBottom: 40 }}>
            <Step title="Info" /><Step title="Upload" /><Step title="Done" />
        </Steps>

        {currentStep < 2 && (
          <Form form={form} layout="vertical" initialValues={{ vendorName: verifiedVendorName }}>
            <Card title="Information" bordered={false}>
              <Form.Item label="Vendor Name" name="vendorName">
                <Input disabled />
              </Form.Item>
              <Form.Item label="Date"><DatePicker disabled style={{width: '100%'}} placeholder={new Date().toLocaleDateString()} /></Form.Item>
            </Card>
            <Divider />
            <Card title="File" bordered={false}>
               <Upload.Dragger fileList={fileList} onChange={handleFileChange} beforeUpload={() => false} accept=".pdf" maxCount={1}>
                  <p className="ant-upload-text">Click or drag PDF file to upload</p>
               </Upload.Dragger>
            </Card>
            <Divider />
            <Card title="Items" bordered={false} extra={<Button onClick={handleAddItem}>Add</Button>}>
              <Table dataSource={items} columns={columns} pagination={false} size="small" />
            </Card>
            <div style={{ marginTop: 20, textAlign: 'center' }}>
               <Button type="primary" size="large" onClick={handleSubmit} loading={uploading}>Submit</Button>
            </div>
          </Form>
        )}
        {currentStep === 2 && <Result status="success" title="Submitted!" />}
      </Card>
    </div>
  );
}

export default App;