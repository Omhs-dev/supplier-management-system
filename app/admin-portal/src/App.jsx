import React, { useEffect, useState } from 'react';
import { 
  Table, Button, Card, Typography, message, Modal, 
  Input, Space, Popconfirm, Tabs, Tag, Descriptions, Badge, Tooltip, Alert 
} from 'antd';
import { 
  SendOutlined, UserOutlined, PlusOutlined, MailOutlined, 
  DeleteOutlined, EyeOutlined, FilePdfOutlined, 
  UnorderedListOutlined, DownloadOutlined, ReloadOutlined, KeyOutlined 
} from '@ant-design/icons';
import axios from 'axios';
import { Divider } from 'antd'; 

const { Title, Text, Paragraph } = Typography;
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

  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [generatedPass, setGeneratedPass] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  useEffect(() => {
    setVendors([
      { key: '1', name: 'Fruit GmbH', email: testEMAIL },
      { key: '2', name: 'Vegetable KG', email: testEMAIL },
    ]);
    fetchSubmissions(true);
    const intervalId = setInterval(() => { fetchSubmissions(false); }, 5000);
    return () => clearInterval(intervalId);
  }, []); 

  const generateRandomPassword = () => {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let pass = '';
    for (let i = 0; i < 6; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pass;
  };

  const handleAddVendor = () => {
    if (!inputName || !inputEmail) return message.warning('Please enter both Name and Email!');
    setVendors([...vendors, { key: Date.now().toString(), name: inputName, email: inputEmail }]);
    setInputName(''); setInputEmail('');
    message.success('Vendor added!');
  };

  const handlePreSend = (record) => {
    const password = generateRandomPassword();
    setGeneratedPass(password);
    setPreviewData(record);
    setPreviewModalOpen(true);
  };

  const handleConfirmSend = async () => {
    setSendingEmail(true);
    try {
      await axios.post('/odata/v4/vendor/sendInvite', { 
        vendorEmail: previewData.email, 
        vendorName: previewData.name,
        accessCode: generatedPass
      });
      message.success('Email sent successfully!');
      setPreviewModalOpen(false);
      setActiveTab('2');
      fetchSubmissions(true);
    } catch (error) {
      message.error('Failed: ' + error.message);
    } finally {
      setSendingEmail(false);
    }
  };

  const handleDeleteVendor = (key) => setVendors(vendors.filter(item => item.key !== key));

  const fetchSubmissions = async (isInitialLoad = false) => {
    if (isInitialLoad) setLoadingSubmissions(true);
    try {
      const res = await axios.get('/odata/v4/vendor/Submissions?$expand=items&$orderby=submissionDate desc');
      setSubmissions(res.data.value || []);
    } catch (error) {
      console.error(error);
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
    if (!targetRecord?.ID) return message.error("Record ID missing");
    const hideLoading = message.loading("Downloading file...", 0);
    try {
      const res = await axios.get(`/odata/v4/vendor/Submissions(${targetRecord.ID})?$select=content,fileName,mediaType`);
      const fileData = res.data;
      if (!fileData.content) {
        hideLoading();
        return message.warning("No file content found.");
      }
      const byteCharacters = atob(fileData.content);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) { byteNumbers[i] = byteCharacters.charCodeAt(i); }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: fileData.mediaType || 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileData.fileName || `submission.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      hideLoading();
      message.success("Download finished!");
    } catch (e) {
      hideLoading();
      message.error("Download failed.");
    }
  };

  const vendorColumns = [
    { title: 'Vendor Name', dataIndex: 'name', key: 'name', render: text => <><UserOutlined /> {text}</> },
    { title: 'E-Mail', dataIndex: 'email', key: 'email' },
    { title: 'Action', key: 'action', render: (_, record) => (
        <Space>
          <Button type="primary" size="small" icon={<SendOutlined />} onClick={() => handlePreSend(record)}>Send Invite</Button>
          <Popconfirm title="Delete?" onConfirm={() => handleDeleteVendor(record.key)}><Button danger size="small" icon={<DeleteOutlined />}>Delete</Button></Popconfirm>
        </Space>
      ) 
    },
  ];

  const submissionColumns = [
    { title: 'Status', key: 'status', width: 100, render: () => <Tag color="green">SUBMITTED</Tag> },
    { title: 'Vendor', dataIndex: 'vendorName', key: 'vendorName', width: 150 },
    { title: 'Received Time', dataIndex: 'submissionDate', key: 'submissionDate', width: 200, render: (text) => <span style={{color: '#888'}}>{new Date(text).toLocaleString()}</span> },
    { title: 'Document', key: 'file', width: 120, align: 'center', render: (_, r) => r.fileName ? (
        <Tooltip title={`Download ${r.fileName}`}><Button type="dashed" shape="circle" icon={<DownloadOutlined />} style={{ color: '#1890ff', borderColor: '#1890ff' }} onClick={(e) => { e.stopPropagation(); handleDownloadPdf(r); }} /></Tooltip>
      ) : <Text type="secondary">-</Text>
    },
    { title: 'Action', key: 'action', align: 'center', render: (_, record) => <Button type="primary" ghost size="small" icon={<EyeOutlined />} onClick={() => handleViewDetail(record)}>Details</Button> }
  ];

  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#f0f2f5' }}>
      <Card style={{ width: '95%', maxWidth: '1100px', borderRadius: '12px', height: '90vh', display: 'flex', flexDirection: 'column' }} styles={{ body: { flex: 1, overflow: 'auto' } }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <Title level={3} style={{ margin: 0, color: '#1890ff' }}>Supplier Management</Title>
          <Button type="text" danger>Logout</Button>
        </div>

        <Tabs activeKey={activeTab} onChange={setActiveTab} type="card" size="large" items={[
            {
              key: '1', label: <span><MailOutlined /> Send Invites</span>,
              children: (
                <>
                  <div style={{ background: '#fff', padding: '16px', marginBottom: '20px', border: '1px solid #eee', borderRadius: 8 }}>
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
              key: '2', label: <span><UnorderedListOutlined /> Track Submissions <Badge count={submissions?.length || 0} offset={[10, -3]} color="#52c41a" /></span>,
              children: (
                <>
                  <div style={{ marginBottom: 10, textAlign: 'right' }}><Button size="small" icon={<ReloadOutlined />} onClick={() => fetchSubmissions(true)}>Sync Now</Button></div>
                  <Table columns={submissionColumns} dataSource={submissions || []} loading={loadingSubmissions} rowKey="ID" pagination={{ pageSize: 6 }} size="middle" />
                </>
              ),
            }
        ]} />

        <Modal
          title={<span><MailOutlined /> Preview Invitation Email</span>}
          open={previewModalOpen}
          onCancel={() => setPreviewModalOpen(false)}
          width={600}
          footer={[
            <Button key="cancel" onClick={() => setPreviewModalOpen(false)}>Cancel</Button>,
            <Button key="send" type="primary" icon={<SendOutlined />} loading={sendingEmail} onClick={handleConfirmSend}>
              Confirm & Send
            </Button>
          ]}
        >
          {previewData && (
            <div>
               <Alert message="Please review the email content below before sending." type="info" showIcon style={{marginBottom: 16}} />
               
               <Descriptions bordered column={1} size="small" style={{marginBottom: 20}}>
                  <Descriptions.Item label="To">{previewData.name} &lt;{previewData.email}&gt;</Descriptions.Item>
                  <Descriptions.Item label="Access Code">
                    <Text copyable strong style={{ fontSize: 16, color: '#eb2f96' }}>{generatedPass}</Text>
                    <Tag color="red" style={{marginLeft: 10}}>Auto-Generated</Tag>
                  </Descriptions.Item>
               </Descriptions>

               <div style={{ border: '1px solid #d9d9d9', borderRadius: 8, padding: 20, background: '#f9f9f9' }}>
                  <Paragraph>Dear <strong>{previewData.name}</strong>:</Paragraph>
                  <Paragraph>Please click the link below to upload your GR Confirmation.</Paragraph>
                  <Paragraph>
                     For security, you will need to enter the following Access Code:
                  </Paragraph>
                  <Paragraph style={{ textAlign: 'center', fontSize: '24px', fontWeight: 'bold', letterSpacing: '4px', margin: '20px 0', color: '#1890ff' }}>
                    {generatedPass}
                  </Paragraph>
                  <Paragraph>
                     <a href="#">👉 Click here to access the Upload System</a>
                  </Paragraph>
                  <Paragraph>Thank you for your cooperation!</Paragraph>
               </div>
            </div>
          )}
        </Modal>
        <Modal title="Submission Details" open={detailModalOpen} onCancel={() => setDetailModalOpen(false)} footer={null} width={700}>
        </Modal>
      </Card>
    </div>
  );
}

export default App;