import React, { useState, useEffect } from 'react';
import { 
  Table, Button, Card, Typography, message, Modal, 
  Input, InputNumber, Select, Space, Divider, Form 
} from 'antd';
import { 
  PlusOutlined, DeleteOutlined, CloudUploadOutlined, 
  SafetyCertificateOutlined, ShoppingCartOutlined 
} from '@ant-design/icons';
import axios from 'axios';
import './App.css';

const { Title, Text } = Typography;
const { Option } = Select;

const UNIT_OPTIONS = [
  { key: "PCS", text: "pcs" },
  { key: "KG", text: "kg" },
  { key: "G", text: "g" },
  { key: "MTR", text: "m" },
  { key: "CM", text: "cm" },
  { key: "L", text: "L" },
  { key: "ML", text: "mL" },
  { key: "BOX", text: "box" },
];

function App() {
  const [vendorName, setVendorName] = useState(import.meta.env.VITE_DEFAULT_VENDOR || 'Fruit GmbH');
  const [items, setItems] = useState([
    { key: Date.now(), goodsName: '', quantity: '', unit: undefined }
  ]);
  
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleAddItem = () => {
    const newItem = {
      key: Date.now(),
      goodsName: '',
      quantity: '',
      unit: undefined
    };
    setItems([...items, newItem]);
  };

  const handleDeleteItem = (key) => {
    if (items.length === 1) {
      const clearedItem = {
        key: Date.now(),
        goodsName: '',
        quantity: '',
        unit: undefined
      };
      setItems([clearedItem]);
      message.info("Line cleared."); 
      return;
    }

    setItems(items.filter(item => item.key !== key));
  };

  const handleFieldChange = (key, field, value) => {
    const newItems = items.map(item => {
      if (item.key === key) {
        return { ...item, [field]: value };
      }
      return item;
    });
    setItems(newItems);
  };

  const onPreSubmit = () => {
    if (!vendorName) {
      message.error("Please enter Vendor Name.");
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item.goodsName) {
        message.error(`Line ${i + 1}: Goods Name is missing.`);
        return;
      }
      if (!item.quantity || item.quantity <= 0) {
        message.error(`Line ${i + 1}: Quantity must be greater than 0.`);
        return;
      }
      if (!item.unit) {
        message.error(`Line ${i + 1}: Please select a Unit.`);
        return;
      }
    }

    setIsReviewOpen(true);
  };

  const handleFinalSubmit = async () => {
    setIsSubmitting(true);

    const payload = {
      vendorName: vendorName,
      submissionDate: new Date().toISOString(),
      userTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      items: items.map(item => ({
        goodsName: item.goodsName,
        quantity: parseInt(item.quantity),
        unit: item.unit
      }))
    };

    try {
      await axios.post('/odata/v4/vendor/Submissions', payload);
      
      message.success("Submitted successfully! Confirmation email sent.");
      
      setIsReviewOpen(false);
      setItems([{ key: Date.now(), goodsName: '', quantity: '', unit: undefined }]);
      
    } catch (error) {
      console.error(error);
      const errorMsg = error.response?.data?.error?.message || error.message;
      message.error("Submission failed: " + errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns = [
    {
      title: 'Goods Name',
      dataIndex: 'goodsName',
      key: 'goodsName',
      width: '40%',
      render: (text, record) => (
        <Input 
          placeholder="e.g. Apple" 
          value={text} 
          onChange={(e) => handleFieldChange(record.key, 'goodsName', e.target.value)} 
        />
      )
    },
    {
      title: 'Quantity',
      dataIndex: 'quantity',
      key: 'quantity',
      width: '20%',
      render: (value, record) => (
        <InputNumber 
          min={1} 
          style={{ width: '100%' }}
          value={value} 
          onChange={(val) => handleFieldChange(record.key, 'quantity', val)} 
        />
      )
    },
    {
      title: 'Unit',
      dataIndex: 'unit',
      key: 'unit',
      width: '20%',
      render: (value, record) => (
        <Select 
          style={{ width: '100%' }}
          placeholder="Select"
          value={value}
          onChange={(val) => handleFieldChange(record.key, 'unit', val)}
        >
          {UNIT_OPTIONS.map(opt => (
            <Option key={opt.key} value={opt.key}>{opt.text}</Option>
          ))}
        </Select>
      )
    },
    {
      title: 'Action',
      key: 'action',
      render: (_, record) => (
        <Button 
          danger 
          type="text" 
          icon={<DeleteOutlined />} 
          onClick={() => handleDeleteItem(record.key)} 
        />
      )
    }
  ];

  const reviewColumns = [
    { title: 'Goods Name', dataIndex: 'goodsName', key: 'goodsName' },
    { title: 'Quantity', dataIndex: 'quantity', key: 'quantity' },
    { title: 'Unit', dataIndex: 'unit', key: 'unit' },
  ];

  return (
    <div className="app-container">
      
      <Card 
        className="app-card"
        title={
          <div className="card-header">
            <ShoppingCartOutlined className="card-header-icon" />
            <span className="card-header-title">Goods Information Submission</span>
          </div>
        }
      >
        <Form layout="vertical">
            <Form.Item label={<span style={{ fontWeight: 'bold' }}>Vendor Name</span>}>
                <Input 
                  className="vendor-input"
                  prefix={<SafetyCertificateOutlined />} 
                  value={vendorName} 
                  onChange={(e) => setVendorName(e.target.value)} 
                />
            </Form.Item>
        </Form>

        <Divider orientation="left">Items Information</Divider>

        <Table 
          dataSource={items} 
          columns={columns} 
          pagination={false} 
          rowKey="key"
          footer={() => (
            <Button type="dashed" onClick={handleAddItem} icon={<PlusOutlined />} block>
              Add New Line
            </Button>
          )}
        />

        <div className="submit-container">
          <Button 
            type="primary" 
            size="large" 
            icon={<CloudUploadOutlined />} 
            onClick={onPreSubmit}
          >
            Review & Submit
          </Button>
        </div>
      </Card>

      <Modal
        title="Review Your Submission"
        open={isReviewOpen}
        onOk={handleFinalSubmit}
        onCancel={() => setIsReviewOpen(false)}
        okText="Confirm & Submit"
        cancelText="Back to Edit"
        confirmLoading={isSubmitting}
        width={600}
      >
        <div className="review-info-box">
            <Text strong>Vendor:</Text> <Text>{vendorName}</Text>
            <br/>
            <Text strong>Total Items:</Text> <Text>{items.length}</Text>
        </div>
        
        <Table 
            dataSource={items} 
            columns={reviewColumns} 
            pagination={false} 
            size="small" 
            rowKey="key"
            bordered
        />
      </Modal>
    </div>
  );
}

export default App;