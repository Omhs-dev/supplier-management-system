import React, { useEffect, useState, useRef } from 'react';
import { 
  Table, Button, Card, Typography, message, Modal, 
  Input, Space, Popconfirm, Tabs, Tag, Descriptions, Badge, Tooltip 
} from 'antd';
import { 
  SendOutlined, UserOutlined, PlusOutlined, MailOutlined, 
  DeleteOutlined, EyeOutlined, FilePdfOutlined, 
  UnorderedListOutlined, DownloadOutlined, ReloadOutlined 
} from '@ant-design/icons';
import axios from 'axios';
import { Divider } from 'antd';

const { Title, Text } = Typography;
const testEMAIL = import.meta.env.VITE_TEST_EMAIL;

function App() {
  const [activeTab, setActiveTab] = useState('1'); 

  const [vendors, setVendors] = useState([]);
  const [inputName, setInputName] = useState('');
  const [inputEmail, setInputEmail] = useState('');

  const [submissions, setSubmissions] = useState([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [currentDetail, setCurrentDetail] = useState(null);

  useEffect(() => {
    setVendors([
      { key: '1', name: 'Fruit GmbH', email: testEMAIL },
      { key: '2', name: 'Vegetable KG', email: testEMAIL },
    ]);
    
    fetchSubmissions(true);

    const intervalId = setInterval(() => {
      fetchSubmissions(false); 
    }, 500000);
    return () => clearInterval(intervalId);
  }, []); 

  const handleAddVendor = () => {
    if (!inputName || !inputEmail) return message.warning('Please enter both Name and Email!');
    setVendors([...vendors, { key: Date.now().toString(), name: inputName, email: inputEmail }]);
    setInputName(''); setInputEmail('');
    message.success('Vendor added!');
  };

  const handleSendInvite = (record) => {
    Modal.confirm({
      title: 'Confirm Email Sending',
      content: `Send E-Mail to ${record.name}?`,
      onOk: async () => {
        try {
          await axios.post('/odata/v4/vendor/sendInvite', { vendorEmail: record.email, vendorName: record.name });
          message.success('Email sent successfully!');
          setActiveTab('2');
          fetchSubmissions(true);
        } catch (error) {
          message.error('Failed: ' + error.message);
        }
      }
    });
  };

  const handleDeleteVendor = (key) => setVendors(vendors.filter(item => item.key !== key));

  const fetchSubmissions = async (isInitialLoad = false) => {
    if (isInitialLoad) setLoadingSubmissions(true);
    try {
      const res = await axios.get('/odata/v4/vendor/Submissions?$expand=items&$orderby=submissionDate desc');
      
      const data = res.data.value || []; 
      setSubmissions(data);

    } catch (error) {
      console.error(error);
      if (isInitialLoad) message.error("Failed to fetch submissions");
      setSubmissions([]); 
    } finally {
      if (isInitialLoad) setLoadingSubmissions(false);
    }
  };

  const handleViewDetail = (record) => {
    setCurrentDetail(record);
    setDetailModalOpen(true);
  };

  const handleDownloadPdf = async (record) => {
    const targetRecord = record || currentDetail;
    
    if (!targetRecord?.ID) {
      message.error("Cannot identify the record ID.");
      return;
    }

    const hideLoading = message.loading("Downloading file...", 0);

    try {
      const res = await axios.get(`/odata/v4/vendor/Submissions(${targetRecord.ID})?$select=content,fileName,mediaType`);
      
      const fileData = res.data;

      if (!fileData.content) {
        hideLoading();
        message.warning("Server says: No file content found. (Did you restart backend after 50MB fix?)");
        return;
      }

      const byteCharacters = atob(fileData.content);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: fileData.mediaType || 'application/pdf' });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileData.fileName || `submission_${targetRecord.ID.substring(0,8)}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      hideLoading();
      message.success("Download finished!");

    } catch (e) {
      hideLoading();
      console.error(e);
      message.error("Download failed. Please check network or backend logs.");
    }
  };
  
  const vendorColumns = [
    { title: 'Vendor Name', dataIndex: 'name', key: 'name', render: text => <><UserOutlined /> {text}</> },
    { title: 'E-Mail', dataIndex: 'email', key: 'email' },
    { title: 'Action', key: 'action', render: (_, record) => (
        <Space>
          <Button type="primary" size="small" icon={<SendOutlined />} onClick={() => handleSendInvite(record)}>Send</Button>
          <Popconfirm title="Delete?" onConfirm={() => handleDeleteVendor(record.key)}><Button danger size="small" icon={<DeleteOutlined />}>Delete</Button></Popconfirm>
        </Space>
      ) 
    },
  ];

  const submissionColumns = [
    { 
      title: 'Status', key: 'status', width: 100,
      render: () => <Tag color="green">SUBMITTED</Tag> 
    },
    { title: 'Vendor', dataIndex: 'vendorName', key: 'vendorName', width: 150 },
    { 
      title: 'Received Time', dataIndex: 'submissionDate', key: 'submissionDate', width: 200,
      render: (text) => <span style={{color: '#888'}}>{new Date(text).toLocaleString()}</span>
    },
    { 
      title: 'Document', key: 'file', width: 120, align: 'center',
      render: (_, r) => r.fileName ? (
        <Tooltip title={`Download ${r.fileName}`}>
           <Button 
             type="dashed" 
             shape="circle" 
             icon={<DownloadOutlined />} 
             style={{ color: '#1890ff', borderColor: '#1890ff' }}
             onClick={(e) => { 
               e.stopPropagation(); 
               handleDownloadPdf(r); 
             }} 
           />
        </Tooltip>
      ) : <Text type="secondary">-</Text>
    },
    {
      title: 'Action', key: 'action', align: 'center',
      render: (_, record) => (
        <Button type="primary" ghost size="small" icon={<EyeOutlined />} onClick={() => handleViewDetail(record)}>
          Details
        </Button>
      )
    }
  ];

  const itemColumns = [
    { title: 'Goods Name', dataIndex: 'goodsName', key: 'goodsName' },
    { title: 'Quantity', dataIndex: 'quantity', key: 'quantity' },
    { title: 'Unit', dataIndex: 'unit', key: 'unit' },
  ];

  const tabItems = [
    {
      key: '1',
      label: <span><MailOutlined /> Send Invites</span>,
      children: (
        <>
          <div style={{ background: '#f9f9f9', padding: '16px', borderRadius: '8px', marginBottom: '20px', border: '1px solid #eee' }}>
            <Space>
                <span style={{ fontWeight: 'bold' }}>Add Vendor:</span>
                <Input placeholder="Name" prefix={<UserOutlined />} value={inputName} onChange={(e) => setInputName(e.target.value)} style={{ width: 180 }} />
                <Input placeholder="Email" prefix={<MailOutlined />} value={inputEmail} onChange={(e) => setInputEmail(e.target.value)} style={{ width: 220 }} />
                <Button type="primary" icon={<PlusOutlined />} onClick={handleAddVendor}>Add</Button>
            </Space>
          </div>
          <Table columns={vendorColumns} dataSource={vendors} pagination={false} rowKey="key" />
        </>
      ),
    },
    {
      key: '2',
      label: (
        <span>
           <UnorderedListOutlined /> Track Submissions 
           <Badge count={submissions?.length || 0} offset={[10, -3]} color="#52c41a" style={{boxShadow: 'none'}} />
        </span>
      ),
      children: (
        <>
          <div style={{ marginBottom: 10, textAlign: 'right' }}>
             <Text type="secondary" style={{ fontSize: '12px', marginRight: 10 }}>
               Auto-refreshing every 5s...
             </Text>
             <Button size="small" icon={<ReloadOutlined />} onClick={() => fetchSubmissions(true)}>Sync Now</Button>
          </div>
          <Table 
            columns={submissionColumns} 
            dataSource={submissions || []} 
            loading={loadingSubmissions} 
            rowKey="ID" 
            pagination={{ pageSize: 6 }}
            size="middle"
          />
        </>
      ),
    },
  ];

  return (
    <div style={{ 
      width: '100vw', height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', 
      backgroundImage: 'url("https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=2070&auto=format&fit=crop")',
      backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat'
    }}>
      <Card 
        style={{ width: '95%', maxWidth: '1100px', borderRadius: '12px', background: 'rgba(255, 255, 255, 0.98)', height: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
        styles={{ body: { flex: 1, overflow: 'auto' } }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <Title level={3} style={{ margin: 0, color: '#1890ff' }}>Supplier Management System</Title>
          <Button type="text" danger>Logout</Button>
        </div>

        <Tabs 
          activeKey={activeTab} 
          onChange={setActiveTab} 
          items={tabItems} 
          type="card"
          size="large"
        />

        <Modal 
          title={<span><FilePdfOutlined /> Submission Details</span>}
          open={detailModalOpen} 
          onCancel={() => setDetailModalOpen(false)}
          width={700}
          footer={[
            <Button key="close" onClick={() => setDetailModalOpen(false)}>Close</Button>,
            currentDetail?.content && (
              <Button key="download" type="primary" icon={<DownloadOutlined />} onClick={() => handleDownloadPdf(null)}>
                Download {currentDetail.fileName}
              </Button>
            )
          ]}
        >
          {currentDetail && (
            <div>
              <Descriptions size="small" column={2} bordered>
                <Descriptions.Item label="Vendor">{currentDetail.vendorName}</Descriptions.Item>
                <Descriptions.Item label="Time">{new Date(currentDetail.submissionDate).toLocaleString()}</Descriptions.Item>
                <Descriptions.Item label="File Name">
                    {currentDetail.fileName || "No Attachment"}
                </Descriptions.Item>
                <Descriptions.Item label="File Type">
                    {currentDetail.mediaType || "PDF"}
                </Descriptions.Item>
              </Descriptions>
              
              <Divider orientation="left">Submitted Items</Divider>
              
              <Table 
                dataSource={currentDetail.items || []} 
                columns={itemColumns} 
                pagination={false} 
                rowKey={(r) => r.ID || Math.random()} 
                size="small"
                bordered
              />
            </div>
          )}
        </Modal>

      </Card>
    </div>
  );
}

export default App;