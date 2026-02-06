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

    const intervalId = setInterval(() => { fetchSubmissions(false); }, 10000);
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

  const itemDetailColumns = [
    { title: 'Goods Name', dataIndex: 'goodsName', key: 'goodsName' },
    { title: 'Quantity', dataIndex: 'quantity', key: 'quantity' },
    { title: 'Unit', dataIndex: 'unit', key: 'unit' },
  ];

  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundImage: 'url("https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=2670&auto=format&fit=crop")',
      backgroundSize: 'cover',
      backgroundPosition: 'center', 
      backgroundRepeat: 'no-repeat'}}>
      <Card style={{ width: '95%', maxWidth: '1100px', borderRadius: '12px', height: '90vh', display: 'flex', flexDirection: 'column', background: 'rgba(255, 255, 255, 0.95)', boxShadow: '0 8px 32px rgba(0, 0, 0, 0.1)'}} styles={{ body: { flex: 1, overflow: 'auto' } }}>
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
          title={<span><MailOutlined /> Confirm Email Delivery</span>}
          open={previewModalOpen}
          onCancel={() => setPreviewModalOpen(false)}
          width={750}
          footer={[
            <Button key="cancel" onClick={() => setPreviewModalOpen(false)}>Cancel</Button>,
            <Button key="send" type="primary" icon={<SendOutlined />} loading={sendingEmail} onClick={handleConfirmSend}>
              Send 2 Emails Now
            </Button>
          ]}
        >
          {previewData && (
             <div>
                <Alert message="Security Protocol Active" type="info" showIcon style={{marginBottom: 20}} />
                <Descriptions bordered column={2} size="small">
                    <Descriptions.Item label="Recipient">{previewData.name}</Descriptions.Item>
                    <Descriptions.Item label="Target Email">{previewData.email}</Descriptions.Item>
                    <Descriptions.Item label="Generated Password">{generatedPass}</Descriptions.Item>
                </Descriptions>
             </div>
          )}
        </Modal>

        <Modal
          title={<span><MailOutlined /> Confirm Email Delivery</span>}
          open={previewModalOpen}
          onCancel={() => setPreviewModalOpen(false)}
          width={750}
          footer={[
            <Button key="cancel" onClick={() => setPreviewModalOpen(false)}>Cancel</Button>,
            <Button key="send" type="primary" icon={<SendOutlined />} loading={sendingEmail} onClick={handleConfirmSend}>
              Send 2 Emails Now
            </Button>
          ]}
        >
          {previewData && (
            <div>
               <Alert 
                 description={<span>System will send <strong>TWO separate emails</strong> to <strong>{previewData.email}</strong>.</span>}
                 type="info" 
                 showIcon 
                 style={{marginBottom: 20}} 
               />
               
                <Descriptions bordered column={2} size="small" style={{marginBottom: 20}}>
                    <Descriptions.Item label="Recipient">{previewData.name}</Descriptions.Item>
                    <Descriptions.Item label="Target Email">{previewData.email}</Descriptions.Item>
                    <Descriptions.Item label="Generated Password" span={2}>
                      <Text copyable strong style={{ fontSize: 16, color: '#eb2f96' }}>{generatedPass}</Text>
                      <Tag color="red" style={{marginLeft: 10}}>Will be sent in Email 2</Tag>
                    </Descriptions.Item>
                </Descriptions>

               <div style={{ border: '1px solid #d9d9d9', borderRadius: 8, overflow: 'hidden', marginBottom: 20 }}>
                  <div style={{ background: '#f0f5ff', padding: '10px 15px', borderBottom: '1px solid #d9d9d9' }}>
                      <Tag color="blue" style={{fontWeight: 'bold'}}>Email 1</Tag> <Text type="secondary">(Contains Link)</Text>
                      <div style={{ marginTop: 8 }}>
                          <Text strong>Subject: </Text> 
                          <Text>[Step 1/2] Action Required: Upload GR Confirmation</Text>
                      </div>
                  </div>
                  
                  <div style={{ background: 'white', padding: 20 }}>
                      <Title level={4} style={{color: '#0070f2', marginTop: 0}}>GR Confirmation Request</Title>
                      <Paragraph>Dear {previewData.name},</Paragraph>
                      <Paragraph>Please click the link below to access the upload portal.</Paragraph>
                      
                      <div style={{ textAlign: 'center', margin: '25px 0' }}>
                          <span style={{
                              background: '#0070f2', color: 'white', padding: '12px 24px', 
                              borderRadius: 4, fontWeight: 'bold', fontSize: '14px',
                              cursor: 'not-allowed', boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                          }}>
                             👉 Open Upload Portal
                          </span>
                      </div>

                      <div style={{ background: '#fffbe6', border: '1px solid #ffe58f', padding: 10, borderRadius: 4, color: '#d46b08', fontSize: '13px' }}>
                        <strong>🔒 Security Notice:</strong><br/>
                        For security reasons, the <strong>Access Code</strong> required to login has been sent to you in a <strong>separate email</strong>.
                      </div>
                  </div>
               </div>

               <div style={{ border: '1px solid #d9d9d9', borderRadius: 8, overflow: 'hidden' }}>
                   <div style={{ background: '#f6ffed', padding: '10px 15px', borderBottom: '1px solid #d9d9d9' }}>
                      <Tag color="green" style={{fontWeight: 'bold'}}>Email 2</Tag> <Text type="secondary">(Contains Password)</Text>
                      <div style={{ marginTop: 8 }}>
                          <Text strong>Subject: </Text> 
                          <Text>[Step 2/2] Your Security Access Code</Text>
                      </div>
                   </div>

                   <div style={{ background: 'white', padding: 20 }}>
                      <Title level={4} style={{color: '#333', marginTop: 0}}>Security Access Code</Title>
                      <Paragraph>Dear {previewData.name},</Paragraph>
                      <Paragraph>Please use the following code to access the GR Upload Portal (link sent in previous email):</Paragraph>
                      
                      <div style={{ 
                          background: '#f4f4f4', padding: 15, borderRadius: 5, margin: '20px 0', 
                          textAlign: 'center', borderLeft: '5px solid #52c41a' 
                      }}>
                          <div style={{ color: '#666', fontSize: 12, textTransform: 'uppercase' }}>Access Code</div>
                          <Title level={2} style={{margin: '5px 0', letterSpacing: 8, color: '#333', fontFamily: 'monospace'}}>
                              {generatedPass}
                          </Title>
                      </div>

                      <Text type="secondary" style={{fontSize: 12}}>Do not share this code with anyone.</Text>
                   </div>
               </div>
            </div>
          )}
        </Modal>

        <Modal 
          title={<span><FilePdfOutlined /> Submission Details</span>}
          open={detailModalOpen} 
          onCancel={() => setDetailModalOpen(false)}
          width={700}
          footer={[
            <Button key="close" onClick={() => setDetailModalOpen(false)}>Close</Button>,
            currentDetail?.content && (
              <Button key="download" type="primary" icon={<DownloadOutlined />} onClick={() => handleDownloadPdf(null)}>
                Download PDF
              </Button>
            )
          ]}
        >
          {currentDetail ? (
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
                columns={itemDetailColumns} 
                pagination={false} 
                rowKey={(r) => r.ID || Math.random()} 
                size="small"
                bordered
                locale={{ emptyText: 'No items found within this submission' }}
              />
            </div>
          ) : (
             <div style={{textAlign: 'center', padding: 20}}>Loading details...</div>
          )}
        </Modal>

      </Card>
    </div>
  );
}

export default App;