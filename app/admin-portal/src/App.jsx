import React, { useEffect, useState } from 'react';
import {
	Table, Button, Card, Typography, message, Modal,
	Input, Space, Popconfirm, Tabs, Tag, Descriptions, Badge, Tooltip, Alert, Form
} from 'antd';
import {
	SendOutlined, UserOutlined, PlusOutlined, MailOutlined,
	DeleteOutlined, EyeOutlined, FilePdfOutlined,
	UnorderedListOutlined, DownloadOutlined, ReloadOutlined, KeyOutlined,
	ExportOutlined, ImportOutlined, UploadOutlined, EditOutlined
} from '@ant-design/icons';
import axios from 'axios';
import { v4 as uuid } from "uuid";
import { Divider } from 'antd';

const isStandalonePortal = window.location.hostname.includes('admin-portal-web') || window.location.hostname.includes('supplier-portal-web');
// If standalone is false (which is true locally and in router deployment), axios.defaults.baseURL is empty string (relative)
axios.defaults.baseURL = isStandalonePortal
	? 'https://dev-tum42-mc1bdzza-dev-schwarz-supplier-management-system-srv.cfapps.eu30.hana.ondemand.com'
	: '';

const isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const isViteDevPort = window.location.port === '5173' || window.location.port === '5174';

// For router deployment, window.location.host points to router, which we want.
// Relative URL "/schwarz-logo/..." will hit the router.
const backendPublicBaseUrl = axios.defaults.baseURL || (isLocalDev && isViteDevPort ? 'http://localhost:4004' : ''); 
const schwarzLogoUrl = `${backendPublicBaseUrl}/schwarz-logo/SchwarzDigits_Logo_primary_horizontal_pos_RGB.png`;

const { Title, Text, Paragraph } = Typography;

function App() {
	const [activeTab, setActiveTab] = useState('1');
	const [suppliers, setSuppliers] = useState([]);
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

	const [exportModalVisible, setExportModalVisible] = useState(false);
	const [exportPassword, setExportPassword] = useState('');
	const [importModalVisible, setImportModalVisible] = useState(false);
	const [importPassword, setImportPassword] = useState('');
	const [pendingImportFile, setPendingImportFile] = useState(null);

	const [editModalOpen, setEditModalOpen] = useState(false);
	const [editingSupplier, setEditingSupplier] = useState(null);
	const [editForm] = Form.useForm();
	
	const handleExport = async () => {
		if (!exportPassword) return message.warning("Password required!");
		try {
			const res = await axios.post('/export-suppliers', { password: exportPassword }, { responseType: 'blob' });
			const contentDisposition = res.headers?.['content-disposition'] || '';
			const fileNameMatch = /filename="?([^";]+)"?/i.exec(contentDisposition);
			const downloadName = fileNameMatch ? decodeURIComponent(fileNameMatch[1]) : 'suppliers_encrypted.7z';
			const url = window.URL.createObjectURL(new Blob([res.data]));
			const link = document.createElement('a');
			link.href = url;
			link.setAttribute('download', downloadName);
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			window.URL.revokeObjectURL(url);
			setExportModalVisible(false);
			setExportPassword('');
			message.success("Export successful!");
		} catch (e) {
			console.log("Error: ", e.message)
			const blobText = await e?.response?.data?.text?.();
			if (blobText) {
				message.error(blobText);
			} else {
				message.error("Export failed.");
			}
		}
	};

	const handleImportSelect = async (e) => {
		const file = e.target.files[0];
		if (!file) return;
		if (!file.name.toLowerCase().endsWith('.7z')) {
			message.error('Only .7z file is supported.');
			e.target.value = null;
			return;
		}
		setPendingImportFile(file);
		setImportModalVisible(true);
		e.target.value = null;
	};

	const handleImportConfirm = async () => {
		if (!pendingImportFile) return message.warning('Please select a 7z file first.');
		if (!importPassword) return message.warning('Please enter import password.');

		const formData = new FormData();
		formData.append('file', pendingImportFile);
		formData.append('password', importPassword);

		const hide = message.loading("Importing...", 0);
		try {
			await axios.post('/import-suppliers', formData, {
				headers: { 'Content-Type': 'multipart/form-data' }
			});
			hide();
			message.success("Import successful!");
			setImportModalVisible(false);
			setImportPassword('');
			setPendingImportFile(null);
			fetchSuppliers();
		} catch (err) {
			hide();
			console.log("Error: ", err.message)
			const backendMsg = typeof err?.response?.data === 'string' ? err.response.data : '';
			message.error(backendMsg || "Import failed.");
		}
	};

	useEffect(() => {
		fetchSuppliers();
		fetchSubmissions(true);

		const intervalId = setInterval(() => { fetchSubmissions(false); }, 10000);
		return () => clearInterval(intervalId);
	}, []);

	const fetchSuppliers = async () => {
		try {
			const res = await axios.get('/odata/v4/admin/Suppliers');

			const mappedSuppliers = res.data.value.map(v => ({
				key: v.ID,
				name: v.name,
				email: v.email
			}));
			setSuppliers(mappedSuppliers);
		} catch (error) {
			console.error("Error fetching suppliers:", error);
			message.error('Failed to load suppliers');
		}
	};

	const generateRandomPassword = () => {
		const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
		let pass = '';
		for (let i = 0; i < 6; i++) {
			pass += chars.charAt(Math.floor(Math.random() * chars.length));
		}
		return pass;
	};

	const handleAddSupplier = async () => {
		if (!inputName || !inputEmail) return message.warning('Please enter both Name and Email!');

		const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
		if (!emailRegex.test(inputEmail)) {
			return message.error('Please enter a valid email address!');
		}

		const newId = uuid();
		try {
			await axios.post('/odata/v4/admin/Suppliers', {
				ID: newId,
				name: inputName,
				email: inputEmail,
			});

			setSuppliers([...suppliers, { key: newId, name: inputName, email: inputEmail }]);
			setInputName('');
			setInputEmail('');
			message.success('Supplier added!');
		} catch (error) {
			console.error("Error adding supplier:", error);
			message.error('Failed to add supplier');
		}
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
			await axios.post('/odata/v4/supplier/sendInvite', {
				supplierEmail: previewData.email,
				supplierName: previewData.name,
				accessCode: generatedPass
			});
			message.success('Email sent successfully!');
			setPreviewModalOpen(false);
			setActiveTab('2');
			fetchSubmissions(true);
		} catch (error) {
			const backendMsg = error?.response?.data?.error?.message
				|| error?.response?.data?.message
				|| (typeof error?.response?.data === 'string' ? error.response.data : '');
			message.error(backendMsg || ('Failed: ' + error.message));
		} finally {
			setSendingEmail(false);
		}
	};

	const handleEditSupplier = (record) => {
		setEditingSupplier(record);
		editForm.setFieldsValue({
			name: record.name,
			email: record.email
		});
		setEditModalOpen(true);
	};

	const handleSaveEdit = async () => {
		try {
			const values = await editForm.validateFields();
			await axios.patch(`/odata/v4/admin/Suppliers(${editingSupplier.key})`, {
				name: values.name,
				email: values.email
			});
			message.success('Supplier updated!');
			setEditModalOpen(false);
			// Refresh local state
			setSuppliers(prev => prev.map(s => s.key === editingSupplier.key ? { ...s, ...values } : s));
		} catch (e) {
			console.error("Edit failed", e);
			message.error("Failed to update supplier.");
		}
	};

	const handleDeleteSupplier = async (key) => {
		try {
			await axios.delete(`/odata/v4/admin/Suppliers(${key})`);
			setSuppliers(prevSuppliers => prevSuppliers.filter(item => item.key !== key));
			message.success('Supplier deleted successfully');
		} catch (error) {
			console.error("Error deleting supplier:", error);
			message.error('Failed to delete supplier');
		}
	};

	const fetchSubmissions = async (isInitialLoad = false) => {
		if (isInitialLoad) setLoadingSubmissions(true);
		try {
			const res = await axios.get('/odata/v4/admin/Submissions?$expand=items&$orderby=submissionDate desc');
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

	const handleDeleteSubmission = async (id) => {
		try {
			await axios.delete(`/odata/v4/admin/Submissions(${id})`);
			setSubmissions(prev => prev.filter(item => item.ID !== id));
			if (currentDetail?.ID === id) {
				setDetailModalOpen(false);
				setCurrentDetail(null);
			}
			message.success('Submission deleted successfully');
		} catch (error) {
			console.error("Error deleting submission:", error);
			message.error('Failed to delete submission');
		}
	};

	const handleDownloadPdf = async (record) => {
		const targetRecord = record || currentDetail;
		if (!targetRecord?.ID) return message.error("Record ID missing");
		const hideLoading = message.loading("Downloading file...", 0);
		try {
			const res = await axios.get(`/download-submission/${encodeURIComponent(targetRecord.ID)}`, {
				responseType: 'blob'
			});
			const blob = res.data;
			const contentDisposition = res.headers?.['content-disposition'] || '';
			const fileNameMatch = /filename="?([^";]+)"?/i.exec(contentDisposition);
			const downloadName = fileNameMatch ? decodeURIComponent(fileNameMatch[1]) : (targetRecord.fileName || 'submission.pdf');
			const url = window.URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.setAttribute('download', downloadName);
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			window.URL.revokeObjectURL(url);
			hideLoading();
			message.success("Download finished!");
		} catch (e) {
			hideLoading();
			console.log("Error: ", e.message)
			const blobText = await e?.response?.data?.text?.();
			if (blobText) {
				message.error(blobText);
			} else {
				message.error("Download failed.");
			}
		}
	}

	const supplierColumns = [
		{ title: 'Supplier Name', dataIndex: 'name', key: 'name', render: text => <><UserOutlined /> {text}</> },
		{ title: 'E-Mail', dataIndex: 'email', key: 'email' },
		{
			title: 'Action', key: 'action', render: (_, record) => (
				<Space>
					<Button type="primary" size="small" icon={<SendOutlined />} onClick={() => handlePreSend(record)}>Send Invite</Button>
					<Button size="small" icon={<EditOutlined />} onClick={() => handleEditSupplier(record)}>Edit</Button>
					<Popconfirm title="Delete?" onConfirm={() => handleDeleteSupplier(record.key)}><Button danger size="small" icon={<DeleteOutlined />}>Delete</Button></Popconfirm>
				</Space>
			)
		},
	];

	const submissionColumns = [
		{
			title: 'Status', key: 'status', width: 140, dataIndex: 'status',
			render: (status) => {
				const s = status ? status.toUpperCase() : 'SUBMITTED';
				if (s === 'SENT') return <Tag color="processing">WAITING</Tag>;
				if (s === 'PENDING') return <Tag color="default">PENDING</Tag>;
				if (s === 'EXPIRED_LIMIT') return <Tag color="orange">LINK EXPIRED</Tag>;
				if (s === 'EXPIRED_BLOCK') return <Tag color="red">PWD LOCKED</Tag>;
				if (s === 'EXPIRED') return <Tag color="error">EXPIRED</Tag>;
				return <Tag color="green">SUBMITTED</Tag>;
			}
		},
		{ title: 'Supplier', dataIndex: 'supplierName', key: 'supplierName', width: 150 },
		{ title: 'Received Time', dataIndex: 'submissionDate', key: 'submissionDate', width: 200, render: (text) => <span style={{ color: '#888' }}>{new Date(text).toLocaleString()}</span> },
		{
			title: 'Document', key: 'file', width: 120, align: 'center', render: (_, r) => r.fileName ? (
				<Tooltip title={`Download ${r.fileName}`}><Button type="dashed" shape="circle" icon={<DownloadOutlined />} style={{ color: '#1890ff', borderColor: '#1890ff' }} onClick={(e) => { e.stopPropagation(); handleDownloadPdf(r); }} /></Tooltip>
			) : <Text type="secondary">-</Text>
		},
		{ title: 'Action', key: 'action', align: 'center', render: (_, record) => <Button type="primary" ghost size="small" icon={<EyeOutlined />} onClick={() => handleViewDetail(record)}>Details</Button> },
		{
			title: 'Delete', key: 'delete', align: 'center',
			render: (_, record) => (
				<Popconfirm title="Delete this submission?" onConfirm={() => handleDeleteSubmission(record.ID)}>
					<Button danger size="small" icon={<DeleteOutlined />}>Delete</Button>
				</Popconfirm>
			)
		}
	];

	const itemDetailColumns = [
		{ title: 'Goods Name', dataIndex: 'goodsName', key: 'goodsName' },
		{ title: 'Quantity', dataIndex: 'quantity', key: 'quantity' },
		{ title: 'Unit', dataIndex: 'unit', key: 'unit' },
	];

	return (
		<div style={{
			width: '100vw', height: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundImage: 'url("https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=2670&auto=format&fit=crop")',
			backgroundSize: 'cover',
			backgroundPosition: 'center',
			backgroundRepeat: 'no-repeat'
		}}>
			<Card style={{ width: '95%', maxWidth: '1100px', borderRadius: '12px', height: '90vh', display: 'flex', flexDirection: 'column', background: 'rgba(255, 255, 255, 0.95)', boxShadow: '0 8px 32px rgba(0, 0, 0, 0.1)' }} styles={{ body: { flex: 1, overflow: 'auto' } }}>
				<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
					<Title level={3} style={{ margin: 0, color: '#1890ff' }}>Schwarz Supplier Management System</Title>
					<div style={{ height: 60, display: 'flex', alignItems: 'center', marginRight: 40 }}>
						<img
							src={schwarzLogoUrl}
							alt="Schwarz IT"
							style={{ height: 60, width: 200, objectFit: 'contain', display: 'block' }}
						/>
					</div>
				</div>

				<Tabs activeKey={activeTab} onChange={setActiveTab} type="card" size="large" items={[
					{
						key: '1', label: <span><MailOutlined /> Send Invites</span>,
						children: (
							<>
								<div style={{ background: '#fff', padding: '16px', marginBottom: '20px', border: '1px solid #eee', borderRadius: 8 }}>
									<Space wrap>
										<span style={{ fontWeight: 'bold' }}>Add Supplier:</span>
										<Input placeholder="Name" prefix={<UserOutlined />} value={inputName} onChange={(e) => setInputName(e.target.value)} style={{ width: 180 }} />
										<Input placeholder="Email" prefix={<MailOutlined />} value={inputEmail} onChange={(e) => setInputEmail(e.target.value)} style={{ width: 220 }} />
										<Button type="primary" icon={<PlusOutlined />} onClick={handleAddSupplier}>Add</Button>
										
										<Divider type="vertical" style={{ height: '24px', margin: '0 8px' }} />
										
										<Tooltip title="Export to Encrypted 7z"><Button icon={<ExportOutlined />} onClick={() => setExportModalVisible(true)}>Export</Button></Tooltip>
										<Tooltip title="Import from encrypted 7z"><Button icon={<ImportOutlined />} onClick={() => document.getElementById('importInput').click()}>Import</Button></Tooltip>
										<input id="importInput" type="file" accept=".7z" style={{ display: 'none' }} onChange={handleImportSelect} />
									</Space>
								</div>
								<Table columns={supplierColumns} dataSource={suppliers} pagination={false} rowKey="key" />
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
							<Alert message="Security Protocol Active" type="info" showIcon style={{ marginBottom: 20 }} />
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
								style={{ marginBottom: 20 }}
							/>

							<Descriptions bordered column={2} size="small" style={{ marginBottom: 20 }}>
								<Descriptions.Item label="Recipient">{previewData.name}</Descriptions.Item>
								<Descriptions.Item label="Target Email">{previewData.email}</Descriptions.Item>
								<Descriptions.Item label="Generated Password" span={2}>
									<Text copyable strong style={{ fontSize: 16, color: '#eb2f96' }}>{generatedPass}</Text>
									<Tag color="red" style={{ marginLeft: 10 }}>Will be sent in Email 2</Tag>
								</Descriptions.Item>
							</Descriptions>

							<div style={{ border: '1px solid #d9d9d9', borderRadius: 8, overflow: 'hidden', marginBottom: 20 }}>
								<div style={{ background: '#f0f5ff', padding: '10px 15px', borderBottom: '1px solid #d9d9d9' }}>
									<Tag color="blue" style={{ fontWeight: 'bold' }}>Email 1</Tag> <Text type="secondary">(Contains Link)</Text>
									<div style={{ marginTop: 8 }}>
										<Text strong>Subject: </Text>
										<Text>[Step 1/2] Action Required: Upload SMS Data</Text>
									</div>
								</div>

								<div style={{ background: 'white', padding: 20 }}>
									<Title level={4} style={{ color: '#0070f2', marginTop: 0 }}>Supplier Upload Request</Title>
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
										<strong>🔒 Security Notice:</strong><br />
										For security reasons, the <strong>Access Code</strong> required to login has been sent to you in a <strong>separate email</strong>.
									</div>
								</div>
							</div>

							<div style={{ border: '1px solid #d9d9d9', borderRadius: 8, overflow: 'hidden' }}>
								<div style={{ background: '#f6ffed', padding: '10px 15px', borderBottom: '1px solid #d9d9d9' }}>
									<Tag color="green" style={{ fontWeight: 'bold' }}>Email 2</Tag> <Text type="secondary">(Contains Password)</Text>
									<div style={{ marginTop: 8 }}>
										<Text strong>Subject: </Text>
										<Text>[Step 2/2] Your Security Access Code</Text>
									</div>
								</div>

								<div style={{ background: 'white', padding: 20 }}>
									<Title level={4} style={{ color: '#333', marginTop: 0 }}>Security Access Code</Title>
									<Paragraph>Dear {previewData.name},</Paragraph>
									<Paragraph>Please use the following code to access the Upload Portal (link sent in previous email):</Paragraph>

									<div style={{
										background: '#f4f4f4', padding: 15, borderRadius: 5, margin: '20px 0',
										textAlign: 'center', borderLeft: '5px solid #52c41a'
									}}>
										<div style={{ color: '#666', fontSize: 12, textTransform: 'uppercase' }}>Access Code</div>
										<Title level={2} style={{ margin: '5px 0', letterSpacing: 8, color: '#333', fontFamily: 'monospace' }}>
											{generatedPass}
										</Title>
									</div>

									<Text type="secondary" style={{ fontSize: 12 }}>Do not share this code with anyone.</Text>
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
								<Descriptions.Item label="Supplier">{currentDetail.supplierName}</Descriptions.Item>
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
						<div style={{ textAlign: 'center', padding: 20 }}>Loading details...</div>
					)}
				</Modal>

				<Modal
					title="Export Encrypted Suppliers"
					open={exportModalVisible}
					onCancel={() => setExportModalVisible(false)}
					onOk={handleExport}
					okText="Export & Download"
				>
					<Alert type="info" showIcon message="File will be encrypted with 7-Zip (AES-256)." style={{ marginBottom: 15 }} />
					<Input.Password
						placeholder="Enter encryption password"
						value={exportPassword}
						onChange={e => setExportPassword(e.target.value)}
					/>
				</Modal>

				<Modal
					title="Import Encrypted Suppliers"
					open={importModalVisible}
					onCancel={() => {
						setImportModalVisible(false);
						setImportPassword('');
						setPendingImportFile(null);
					}}
					onOk={handleImportConfirm}
					okText="Import"
				>
					<Alert type="info" showIcon message="Only encrypted .7z file is supported. Password is required." style={{ marginBottom: 15 }} />
					{pendingImportFile && <Paragraph type="secondary" style={{ marginBottom: 12 }}>Selected: {pendingImportFile.name}</Paragraph>}
					<Input.Password
						placeholder="Enter archive password"
						value={importPassword}
						onChange={e => setImportPassword(e.target.value)}
					/>
				</Modal>

				<Modal
					title="Edit Supplier"
					open={editModalOpen}
					onCancel={() => setEditModalOpen(false)}
					onOk={handleSaveEdit}
					okText="Save Changes"
				>
					<Form form={editForm} layout="vertical">
						<Form.Item name="name" label="Supplier Name" rules={[{ required: true }]}>
							<Input prefix={<UserOutlined />} placeholder="Name" />
						</Form.Item>
						<Form.Item name="email" label="Email" rules={[{ required: true, type: 'email' }]}>
							<Input prefix={<MailOutlined />} placeholder="Email" />
						</Form.Item>
					</Form>
				</Modal>

			</Card>
		</div>
	);
}

export default App;